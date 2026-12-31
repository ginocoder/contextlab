const FORBIDDEN = [
  /PROMPTSTEPLAB_PROVIDER_API_KEY/i,
  /authorization/i,
  /bearer\s+/i,
  /sk-[A-Za-z0-9]/,
]

export function safeLogLine(entry) {
  const line = {
    ts: entry.ts,
    status: entry.status,
    latencyMs: entry.latencyMs,
    model: entry.model ?? null,
    usage: entry.usage ?? null,
  }
  return JSON.stringify(line)
}

export function assertLogSafe(text, secrets = []) {
  const haystack = String(text)
  for (const re of FORBIDDEN) {
    if (re.test(haystack)) {
      throw new Error(`Log contained a forbidden pattern: ${re}`)
    }
  }
  for (const secret of secrets) {
    if (secret && haystack.includes(secret)) {
      throw new Error('Log contained a secret value')
    }
  }
}

export function writeSafeLog(entry, sink = console.log) {
  sink(safeLogLine(entry))
}
