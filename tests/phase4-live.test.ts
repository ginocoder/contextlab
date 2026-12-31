import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { completeLive, probeLiveStatus } from '../src/ui/liveClient'
import { buildProduction } from '../scripts/check-bundle.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const SECRET = 'test-live-secret-value-do-not-leak'
const PROMPT = 'UNIQUE_PROMPT_SHOULD_NOT_APPEAR_IN_LOGS classroom question'

interface Started {
  child?: ChildProcess
  close: () => Promise<void>
  baseUrl: string
  logs: string[]
}

const started: Started[] = []

afterEach(async () => {
  while (started.length) {
    const item = started.pop()
    if (item) await item.close()
  }
})

function track(item: Started) {
  started.push(item)
  return item
}

async function waitFor(url: string, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url)
      if (res.ok || res.status === 404 || res.status === 503) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

async function startMock(mode = 'logprobs') {
  const child = spawn(process.execPath, ['server/mock-provider.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PROMPTSTEPLAB_MOCK_PORT: '0', PROMPTSTEPLAB_MOCK_MODE: mode },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs: string[] = []
  child.stdout?.on('data', (buf) => logs.push(String(buf)))
  child.stderr?.on('data', (buf) => logs.push(String(buf)))
  const baseUrl = await new Promise<string>((resolveUrl, reject) => {
    const timer = setTimeout(() => reject(new Error(`mock did not start: ${logs.join('')}`)), 4000)
    const onData = (buf: Buffer) => {
      const match = String(buf).match(/mock provider (http:\/\/[^\s]+)/)
      if (match) {
        clearTimeout(timer)
        child.stdout?.off('data', onData)
        resolveUrl(match[1]!)
      }
    }
    child.stdout?.on('data', onData)
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`mock exited ${code}: ${logs.join('')}`))
    })
  })
  return track({
    child,
    baseUrl,
    logs,
    close: async () => {
      child.kill('SIGTERM')
      await new Promise((r) => child.once('exit', r))
    },
  })
}

async function startLive(env: Record<string, string>) {
  const logs: string[] = []
  const child = spawn(process.execPath, ['server/index.mjs', '--api-only'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PROMPTSTEPLAB_PORT: '0',
      PROMPTSTEPLAB_HOST: '127.0.0.1',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.on('data', (buf) => logs.push(String(buf)))
  child.stderr?.on('data', (buf) => logs.push(String(buf)))

  const port = await new Promise<number>((resolvePort, reject) => {
    const timer = setTimeout(() => reject(new Error('live server did not start')), 4000)
    const onData = (buf: Buffer) => {
      const text = String(buf)
      const match = text.match(/http:\/\/127\.0\.0\.1:(\d+)/)
      if (match) {
        clearTimeout(timer)
        child.stdout?.off('data', onData)
        resolvePort(Number(match[1]))
      }
    }
    child.stdout?.on('data', onData)
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`live server exited ${code}: ${logs.join('')}`))
    })
  })

  const baseUrl = `http://127.0.0.1:${port}`
  await waitFor(`${baseUrl}/api/live/status`)
  return track({
    child,
    baseUrl,
    logs,
    close: async () => {
      child.kill('SIGTERM')
      await new Promise((r) => child.once('exit', r))
    },
  })
}

function configuredEnv(mockBase: string, extra: Record<string, string> = {}) {
  return {
    PROMPTSTEPLAB_PROVIDER_API_KEY: SECRET,
    PROMPTSTEPLAB_PROVIDER_BASE_URL: mockBase,
    PROMPTSTEPLAB_PROVIDER_MODEL: 'mock-classroom',
    PROMPTSTEPLAB_ALLOW_LOOPBACK_PROVIDER: '1',
    ...extra,
  }
}

function assertLogsSafe(logs: string[]) {
  const text = logs.join('')
  expect(text).not.toContain(SECRET)
  expect(text).not.toContain(PROMPT)
  expect(text.toLowerCase()).not.toContain('authorization')
  expect(text).not.toContain('Bearer')
  expect(text).not.toMatch(/sk-[A-Za-z0-9]/)
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (!line.startsWith('{')) continue
    const parsed = JSON.parse(line) as Record<string, unknown>
    expect(Object.keys(parsed).sort()).toEqual(['latencyMs', 'model', 'status', 'ts', 'usage'])
  }
}

describe('phase 4 live status', () => {
  it('reports unconfigured status without config details', async () => {
    const live = await startLive({
      PROMPTSTEPLAB_PROVIDER_API_KEY: '',
      PROMPTSTEPLAB_PROVIDER_BASE_URL: 'https://api.openai.com/v1',
      PROMPTSTEPLAB_PROVIDER_MODEL: 'gpt-4o-mini',
    })
    const res = await fetch(`${live.baseUrl}/api/live/status`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ liveAvailable: false })
    const complete = await fetch(`${live.baseUrl}/api/live/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: PROMPT }] }),
    })
    expect(complete.status).toBe(503)
    const err = await complete.json()
    expect(err.error).toMatch(/unavailable/i)
    expect(JSON.stringify(err)).not.toContain('PROMPTSTEPLAB')
    expect(JSON.stringify(body)).not.toContain('openai')
  })

  it('reports configured status when the mock provider is allowlisted', async () => {
    const mock = await startMock()
    const live = await startLive(configuredEnv(mock.baseUrl))
    const res = await fetch(`${live.baseUrl}/api/live/status`)
    const body = await res.json()
    expect(body.liveAvailable).toBe(true)
    expect(body.model).toBe('mock-classroom')
    expect(body.sampling.topK).toBe(false)
    expect(JSON.stringify(body)).not.toContain(SECRET)
  })
})

describe('phase 4 live complete', () => {
  it('returns Live text and logprobs from the mock provider', async () => {
    const mock = await startMock('logprobs')
    const live = await startLive(configuredEnv(mock.baseUrl))
    const res = await fetch(`${live.baseUrl}/api/live/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: PROMPT }],
        temperature: 0.2,
        top_p: 0.9,
        seed: 42,
        logprobs: true,
      }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.label).toBe('Live')
    expect(body.text).toMatch(/handbook portal/)
    expect(Array.isArray(body.logprobs)).toBe(true)
    expect(body.logprobs.length).toBeGreaterThan(0)
    expect(body.usage.total_tokens).toBe(32)
    assertLogsSafe(live.logs)
  })

  it('omits logprobs when the provider does not return them', async () => {
    const mock = await startMock('nologprobs')
    const live = await startLive(configuredEnv(mock.baseUrl))
    const res = await fetch(`${live.baseUrl}/api/live/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: PROMPT }], logprobs: true }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.label).toBe('Live')
    expect(body.text.length).toBeGreaterThan(0)
    expect(body.logprobs).toBeNull()
    assertLogsSafe(live.logs)
  })

  it('returns an explicit provider error', async () => {
    const mock = await startMock('error')
    const live = await startLive(configuredEnv(mock.baseUrl))
    const res = await fetch(`${live.baseUrl}/api/live/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: PROMPT }] }),
    })
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.error).toMatch(/mock provider failed|Provider/)
    expect(JSON.stringify(body)).not.toContain(SECRET)
    assertLogsSafe(live.logs)
  })

  it('rejects an oversized request', async () => {
    const mock = await startMock()
    const live = await startLive(configuredEnv(mock.baseUrl, { PROMPTSTEPLAB_MAX_BODY_BYTES: '1024' }))
    const huge = 'x'.repeat(4000)
    const res = await fetch(`${live.baseUrl}/api/live/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: huge }] }),
    })
    expect(res.status).toBe(413)
    const body = await res.json()
    expect(body.error).toMatch(/too large/i)
  })

  it('rate-limits complete requests', async () => {
    const mock = await startMock()
    const live = await startLive(configuredEnv(mock.baseUrl, { PROMPTSTEPLAB_RATE_LIMIT_MAX: '2' }))
    const payload = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
    }
    expect((await fetch(`${live.baseUrl}/api/live/complete`, payload)).status).toBe(200)
    expect((await fetch(`${live.baseUrl}/api/live/complete`, payload)).status).toBe(200)
    const limited = await fetch(`${live.baseUrl}/api/live/complete`, payload)
    expect(limited.status).toBe(429)
  })
})

describe('phase 4 client fallback and secrets', () => {
  it('keeps Simulation available when /api/live/status is absent', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('missing')
    })
    const port = await new Promise<number>((resolvePort) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        resolvePort(typeof address === 'object' && address ? address.port : 0)
      })
    })
    track({
      baseUrl: `http://127.0.0.1:${port}`,
      logs: [],
      close: () =>
        new Promise((resolveClose, reject) => server.close((err) => (err ? reject(err) : resolveClose()))),
    })

    const status = await probeLiveStatus((input, init) => fetch(`http://127.0.0.1:${port}${String(input)}`, init))
    expect(status).toEqual({ liveAvailable: false })
    await expect(
      completeLive(
        { messages: [{ role: 'user', content: 'hello' }] },
        (input, init) => fetch(`http://127.0.0.1:${port}${String(input)}`, init),
      ),
    ).rejects.toThrow(/unavailable|failed|Live/i)
  })

  it('treats a non-JSON status response as Live unavailable', async () => {
    const status = await probeLiveStatus(async () => new Response('<html>vite</html>', { headers: { 'content-type': 'text/html' } }))
    expect(status.liveAvailable).toBe(false)
  })

  it('scans dist client assets for secret markers', async () => {
    // Forces NODE_ENV=production; vitest's NODE_ENV=test would produce a non-production bundle.
    buildProduction()
    const dist = join(ROOT, 'dist')
    const needles = ['API_KEY', 'PROMPTSTEPLAB_PROVIDER', 'Authorization', 'sk-']
    const findings: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) {
          walk(path)
          continue
        }
        const text = readFileSync(path, 'utf8')
        for (const needle of needles) {
          if (text.includes(needle)) findings.push(`${path}: ${needle}`)
        }
      }
    }
    walk(dist)
    expect(findings).toEqual([])
  }, 60_000)
})
