import { createServer } from 'node:http'

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { statusCode: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function json(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function logprobContent(text) {
  const tokens = text.split(/(\s+)/).filter(Boolean)
  return tokens.map((token, i) => ({
    token,
    logprob: -0.1 - i * 0.05,
    bytes: null,
    top_logprobs: [
      { token, logprob: -0.1 - i * 0.05, bytes: null },
      { token: token === 'Leave' ? 'Portal' : 'Leave', logprob: -1.4, bytes: null },
    ],
  }))
}

export function createMockProvider(options = {}) {
  options.mode = options.mode || process.env.PROMPTSTEPLAB_MOCK_MODE || 'logprobs'
  const host = options.host ?? '127.0.0.1'
  const requests = []

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${host}`)
    if (req.method === 'GET' && url.pathname === '/health') {
      json(res, 200, { ok: true })
      return
    }
    if (req.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
      json(res, 404, { error: { message: 'not found' } })
      return
    }

    let raw = ''
    try {
      raw = await readBody(req)
    } catch {
      json(res, 413, { error: { message: 'payload too large' } })
      return
    }

    let body = {}
    try {
      body = raw ? JSON.parse(raw) : {}
    } catch {
      json(res, 400, { error: { message: 'invalid json' } })
      return
    }

    const auth = req.headers.authorization || req.headers.Authorization || ''
    requests.push({
      path: url.pathname,
      mode: url.searchParams.get('mode') || options.mode || 'logprobs',
      hasAuth: Boolean(auth),
      model: body.model ?? null,
      messageCount: Array.isArray(body.messages) ? body.messages.length : 0,
      temperature: body.temperature ?? null,
      top_p: body.top_p ?? null,
      seed: body.seed ?? null,
      logprobs: Boolean(body.logprobs),
    })

    const mode = url.searchParams.get('mode') || options.mode || 'logprobs'
    if (mode === 'error' || options.forceError) {
      json(res, 500, { error: { message: 'mock provider failed', type: 'server_error' } })
      return
    }

    const text = options.replyText || 'Request leave in the handbook portal.'
    const includeLogprobs = mode !== 'nologprobs' && Boolean(body.logprobs)
    const usage = {
      prompt_tokens: 24,
      completion_tokens: 8,
      total_tokens: 32,
    }
    const choice = {
      index: 0,
      message: { role: 'assistant', content: text },
      finish_reason: 'stop',
    }
    if (includeLogprobs) {
      choice.logprobs = { content: logprobContent(text) }
    }

    json(res, 200, {
      id: 'mock-cmpl-1',
      object: 'chat.completion',
      model: body.model || 'mock-classroom',
      choices: [choice],
      usage,
    })
  })

  return {
    server,
    requests,
    listen(port = 0) {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const address = server.address()
          resolve({ host, port: address.port, baseUrl: `http://${host}:${address.port}/v1` })
        })
      })
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      })
    },
  }
}

const isDirect = process.argv[1] && process.argv[1].endsWith('mock-provider.mjs')
if (isDirect) {
  const mock = createMockProvider()
  const port = process.env.PROMPTSTEPLAB_MOCK_PORT === '0' ? 0 : Number(process.env.PROMPTSTEPLAB_MOCK_PORT) || 8790
  mock.listen(port).then(({ baseUrl }) => {
    console.log(`mock provider ${baseUrl}`)
  })
}
