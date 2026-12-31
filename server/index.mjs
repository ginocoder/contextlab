import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDotEnv, publicStatus, readLiveConfig } from './config.mjs'
import { writeSafeLog } from './log.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DIST = resolve(ROOT, 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim()
  return req.socket.remoteAddress || 'unknown'
}

function createRateLimiter(max, windowMs) {
  const hits = new Map()
  return function allow(ip) {
    const now = Date.now()
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs)
    if (recent.length >= max) {
      hits.set(ip, recent)
      return false
    }
    recent.push(now)
    hits.set(ip, recent)
    return true
  }
}

function readBody(req, maxBytes) {
  return new Promise((resolveBody, reject) => {
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > maxBytes) {
      req.resume()
      reject(Object.assign(new Error('payload too large'), { statusCode: 413 }))
      return
    }
    const chunks = []
    let size = 0
    let overflow = false
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        overflow = true
        return
      }
      if (!overflow) chunks.push(chunk)
    })
    req.on('end', () => {
      if (overflow) {
        reject(Object.assign(new Error('payload too large'), { statusCode: 413 }))
        return
      }
      resolveBody(Buffer.concat(chunks))
    })
    req.on('error', reject)
  })
}

function redact(text, secret) {
  let out = String(text || '')
  if (secret) out = out.split(secret).join('[redacted]')
  return out.slice(0, 280)
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const prompt = Number(usage.prompt_tokens)
  const completion = Number(usage.completion_tokens)
  const total = Number(usage.total_tokens)
  if (![prompt, completion, total].some((n) => Number.isFinite(n))) return null
  return {
    prompt_tokens: Number.isFinite(prompt) ? prompt : null,
    completion_tokens: Number.isFinite(completion) ? completion : null,
    total_tokens: Number.isFinite(total) ? total : null,
  }
}

function normalizeLogprobs(choice) {
  const content = choice?.logprobs?.content
  if (!Array.isArray(content) || content.length === 0) return null
  return content.map((item) => ({
    token: String(item.token ?? ''),
    logprob: typeof item.logprob === 'number' ? item.logprob : null,
    top: Array.isArray(item.top_logprobs)
      ? item.top_logprobs.map((alt) => ({
          token: String(alt.token ?? ''),
          logprob: typeof alt.logprob === 'number' ? alt.logprob : null,
        }))
      : [],
  }))
}

function validateCompleteBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Request body must be a JSON object.'
  if (!Array.isArray(body.messages) || body.messages.length === 0) return 'messages must be a non-empty array.'
  if (body.messages.length > 64) return 'Too many messages.'
  for (const message of body.messages) {
    if (!message || typeof message !== 'object') return 'Each message must be an object.'
    if (!['system', 'user', 'assistant'].includes(message.role)) return 'Each message needs a supported role.'
    if (typeof message.content !== 'string') return 'Each message needs string content.'
    if (message.content.length > 8000) return 'A message is too long.'
  }
  if (body.top_k != null || body.topK != null) return 'top_k is not supported by this provider API.'
  if (body.temperature != null && (typeof body.temperature !== 'number' || body.temperature < 0 || body.temperature > 2)) {
    return 'temperature must be a number from 0 to 2.'
  }
  if (body.top_p != null && (typeof body.top_p !== 'number' || body.top_p <= 0 || body.top_p > 1)) {
    return 'top_p must be a number from 0 to 1.'
  }
  if (body.seed != null && (!Number.isInteger(body.seed) || body.seed < 0)) return 'seed must be a non-negative integer.'
  if (body.max_tokens != null && (!Number.isInteger(body.max_tokens) || body.max_tokens < 1 || body.max_tokens > 512)) {
    return 'max_tokens must be an integer from 1 to 512.'
  }
  return null
}

async function callProvider(config, body) {
  const payload = {
    model: config.model,
    messages: body.messages,
    logprobs: body.logprobs !== false,
    top_logprobs: 5,
  }
  if (typeof body.temperature === 'number') payload.temperature = body.temperature
  if (typeof body.top_p === 'number') payload.top_p = body.top_p
  if (Number.isInteger(body.seed)) payload.seed = body.seed
  if (Number.isInteger(body.max_tokens)) payload.max_tokens = body.max_tokens

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await fetch(config.completionsUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    const raw = await response.text()
    let parsed = null
    try {
      parsed = raw ? JSON.parse(raw) : null
    } catch {
      parsed = null
    }
    return { response, parsed, raw }
  } finally {
    clearTimeout(timer)
  }
}

async function serveStatic(req, res, urlPath) {
  let relative = decodeURIComponent(urlPath.split('?')[0] || '/')
  if (relative === '/') relative = '/index.html'
  const unsafe = normalize(relative).replace(/^(\.\.(\/|\\|$))+/, '')
  const filePath = resolve(DIST, `.${unsafe.startsWith('/') ? unsafe : `/${unsafe}`}`)
  if (!filePath.startsWith(DIST + sep) && filePath !== DIST) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  try {
    const info = await stat(filePath)
    if (info.isDirectory()) {
      return serveStatic(req, res, join(relative, 'index.html'))
    }
    const data = await readFile(filePath)
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    try {
      const data = await readFile(join(DIST, 'index.html'))
      res.writeHead(200, { 'content-type': MIME['.html'] })
      res.end(data)
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Build the app with npm run build before starting the live server.')
    }
  }
}

export function createLiveServer(options = {}) {
  loadDotEnv(options.cwd ?? ROOT)
  const config = options.config ?? readLiveConfig(options.env ?? process.env)
  const serveDist = options.serveDist !== false
  const logSink = options.log ?? console.log
  const allow = createRateLimiter(config.rateLimitMax, config.rateLimitWindowMs)

  const server = createServer(async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const path = url.pathname

    const finish = (status, usage = null) => {
      writeSafeLog(
        {
          ts: new Date().toISOString(),
          status,
          latencyMs: Date.now() - started,
          model: config.liveAvailable ? config.model : null,
          usage,
        },
        logSink,
      )
    }

    try {
      if (path === '/api/live/status' && req.method === 'GET') {
        sendJson(res, 200, publicStatus(config))
        finish(200)
        return
      }

      if (path === '/api/live/complete' && req.method === 'POST') {
        if (!allow(clientIp(req))) {
          sendJson(res, 429, { error: 'Too many live requests. Wait and try again.' })
          finish(429)
          return
        }
        if (!config.liveAvailable) {
          sendJson(res, 503, { error: 'Live API is unavailable.' })
          finish(503)
          return
        }

        let raw
        try {
          raw = await readBody(req, config.maxBodyBytes)
        } catch (err) {
          const status = err && err.statusCode === 413 ? 413 : 400
          sendJson(res, status, { error: status === 413 ? 'Request is too large.' : 'Could not read the request.' })
          finish(status)
          return
        }

        let body
        try {
          body = JSON.parse(raw.toString('utf8') || '{}')
        } catch {
          sendJson(res, 400, { error: 'Request body must be JSON.' })
          finish(400)
          return
        }

        const invalid = validateCompleteBody(body)
        if (invalid) {
          sendJson(res, 400, { error: invalid })
          finish(400)
          return
        }

        try {
          const { response, parsed } = await callProvider(config, body)
          if (!response.ok) {
            const providerMessage =
              parsed?.error?.message || parsed?.error || `Provider returned HTTP ${response.status}.`
            sendJson(res, 502, {
              error: redact(typeof providerMessage === 'string' ? providerMessage : 'Provider request failed.', config.apiKey),
              providerStatus: response.status,
            })
            finish(502)
            return
          }
          const choice = parsed?.choices?.[0]
          const text = choice?.message?.content
          if (typeof text !== 'string') {
            sendJson(res, 502, { error: 'Provider returned no completion text.' })
            finish(502)
            return
          }
          const usage = normalizeUsage(parsed?.usage)
          sendJson(res, 200, {
            label: 'Live',
            text,
            model: parsed?.model || config.model,
            usage,
            logprobs: normalizeLogprobs(choice),
          })
          finish(200, usage)
          return
        } catch (err) {
          const aborted = err && err.name === 'AbortError'
          sendJson(res, 502, { error: aborted ? 'Provider request timed out.' : 'Provider request failed.' })
          finish(502)
          return
        }
      }

      if (path.startsWith('/api/')) {
        sendJson(res, 404, { error: 'Not found.' })
        finish(404)
        return
      }

      if (!serveDist) {
        sendJson(res, 404, { error: 'Not found.' })
        finish(404)
        return
      }

      await serveStatic(req, res, path)
    } catch {
      if (!res.headersSent) sendJson(res, 500, { error: 'Server error.' })
      finish(500)
    }
  })

  return { server, config }
}

export function startLiveServer(options = {}) {
  const host = options.host ?? process.env.PROMPTSTEPLAB_HOST ?? '127.0.0.1'
  const port = Number(options.port ?? process.env.PROMPTSTEPLAB_PORT ?? 8787)
  const created = createLiveServer(options)
  return new Promise((resolveListen) => {
    created.server.listen(port, host, () => {
      const address = created.server.address()
      resolveListen({ ...created, host, port: address.port })
    })
  })
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isDirect) {
  const apiOnly = process.argv.includes('--api-only')
  startLiveServer({ serveDist: !apiOnly }).then(({ host, port, config }) => {
    const mode = config.liveAvailable ? 'configured' : 'unconfigured'
    console.log(`PromptStepLab live server http://${host}:${port} (${mode})`)
  })
}
