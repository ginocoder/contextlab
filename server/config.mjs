import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

export const DEFAULT_ALLOWED_BASE_URLS = ['https://api.openai.com', 'https://api.openai.com/v1']
export const DEFAULT_ALLOWED_MODELS = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4.1-nano']
export const LOOPBACK_MODELS = ['mock-classroom']

export const DEFAULT_MAX_BODY_BYTES = 16 * 1024
export const DEFAULT_RATE_LIMIT_MAX = 20
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000
export const DEFAULT_PROVIDER_TIMEOUT_MS = 20_000

export function loadDotEnv(cwd = process.cwd()) {
  const path = resolve(cwd, '.env')
  if (!existsSync(path)) return
  const text = readFileSync(path, 'utf8')
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

function trimSlash(url) {
  return url.replace(/\/+$/, '')
}

function isLoopbackUrl(url) {
  try {
    const parsed = new URL(url)
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

export function normalizeBaseUrl(url) {
  return trimSlash(String(url || '').trim())
}

export function completionsUrl(baseUrl) {
  const base = normalizeBaseUrl(baseUrl)
  if (base.endsWith('/v1')) return `${base}/chat/completions`
  return `${base}/v1/chat/completions`
}

export function readLiveConfig(env = process.env) {
  const apiKey = String(env.PROMPTSTEPLAB_PROVIDER_API_KEY || '').trim()
  const baseUrl = normalizeBaseUrl(env.PROMPTSTEPLAB_PROVIDER_BASE_URL || 'https://api.openai.com/v1')
  const model = String(env.PROMPTSTEPLAB_PROVIDER_MODEL || 'gpt-4o-mini').trim()
  const allowLoopback = env.PROMPTSTEPLAB_ALLOW_LOOPBACK_PROVIDER === '1'
  const maxBodyBytes = Number(env.PROMPTSTEPLAB_MAX_BODY_BYTES) || DEFAULT_MAX_BODY_BYTES
  const rateLimitMax = Number(env.PROMPTSTEPLAB_RATE_LIMIT_MAX) || DEFAULT_RATE_LIMIT_MAX
  const rateLimitWindowMs = Number(env.PROMPTSTEPLAB_RATE_LIMIT_WINDOW_MS) || DEFAULT_RATE_LIMIT_WINDOW_MS
  const timeoutMs = Number(env.PROMPTSTEPLAB_PROVIDER_TIMEOUT_MS) || DEFAULT_PROVIDER_TIMEOUT_MS

  const allowedBases = new Set(DEFAULT_ALLOWED_BASE_URLS.map(normalizeBaseUrl))
  const allowedModels = new Set(DEFAULT_ALLOWED_MODELS)
  if (allowLoopback) {
    for (const name of LOOPBACK_MODELS) allowedModels.add(name)
  }

  const urlAllowed = allowedBases.has(baseUrl) || (allowLoopback && isLoopbackUrl(baseUrl))
  const modelAllowed = allowedModels.has(model)
  const liveAvailable = Boolean(apiKey) && urlAllowed && modelAllowed

  return {
    apiKey,
    baseUrl,
    model,
    allowLoopback,
    urlAllowed,
    modelAllowed,
    liveAvailable,
    maxBodyBytes,
    rateLimitMax,
    rateLimitWindowMs,
    timeoutMs,
    completionsUrl: completionsUrl(baseUrl),
  }
}

export function publicStatus(config) {
  if (!config.liveAvailable) return { liveAvailable: false }
  return {
    liveAvailable: true,
    model: config.model,
    sampling: {
      temperature: true,
      topP: true,
      topK: false,
      seed: true,
      seedRepeatable: false,
    },
  }
}
