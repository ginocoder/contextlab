export interface LiveSamplingSupport {
  temperature: boolean
  topP: boolean
  topK: boolean
  seed: boolean
  seedRepeatable: boolean
}

export interface LiveStatus {
  liveAvailable: boolean
  model?: string
  sampling?: LiveSamplingSupport
}

export interface LiveLogprobAlt {
  token: string
  logprob: number | null
}

export interface LiveLogprobToken {
  token: string
  logprob: number | null
  top: LiveLogprobAlt[]
}

export interface LiveUsage {
  prompt_tokens: number | null
  completion_tokens: number | null
  total_tokens: number | null
}

export interface LiveCompleteRequest {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  temperature?: number
  top_p?: number
  seed?: number
  max_tokens?: number
  logprobs?: boolean
}

export interface LiveCompleteResult {
  label: 'Live'
  text: string
  model: string
  usage: LiveUsage | null
  logprobs: LiveLogprobToken[] | null
}

export class LiveRequestError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'LiveRequestError'
    this.status = status
  }
}

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) {
    throw new LiveRequestError('Live API is unavailable.', res.status || 404)
  }
  return res.json()
}

export async function probeLiveStatus(fetchImpl: typeof fetch = fetch): Promise<LiveStatus> {
  try {
    // No JSON Accept header: Vite's static fallback then answers 200 with HTML, which reads as unavailable.
    const res = await fetchImpl('/api/live/status')
    if (!res.ok) return { liveAvailable: false }
    const data = (await readJson(res)) as LiveStatus
    if (!data || data.liveAvailable !== true) return { liveAvailable: false }
    return {
      liveAvailable: true,
      model: typeof data.model === 'string' ? data.model : undefined,
      sampling: data.sampling,
    }
  } catch {
    return { liveAvailable: false }
  }
}

export async function completeLive(
  body: LiveCompleteRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<LiveCompleteResult> {
  const res = await fetchImpl('/api/live/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  let data: { error?: string } & Partial<LiveCompleteResult>
  try {
    data = (await readJson(res)) as { error?: string } & Partial<LiveCompleteResult>
  } catch (err) {
    if (err instanceof LiveRequestError) throw err
    throw new LiveRequestError('Live API is unavailable.', res.status)
  }
  if (!res.ok) {
    throw new LiveRequestError(data.error || `Live request failed (${res.status}).`, res.status)
  }
  if (typeof data.text !== 'string') {
    throw new LiveRequestError('Provider returned no completion text.', res.status)
  }
  return {
    label: 'Live',
    text: data.text,
    model: data.model || 'unknown',
    usage: data.usage ?? null,
    logprobs: Array.isArray(data.logprobs) && data.logprobs.length > 0 ? data.logprobs : null,
  }
}

export function logprobBars(logprobs: LiveLogprobToken[] | null): { id: number; text: string; probability: number }[][] {
  if (!logprobs) return []
  return logprobs.map((step, index) => {
    const source = step.top.length > 0 ? step.top : [{ token: step.token, logprob: step.logprob }]
    return source
      .filter((alt) => typeof alt.logprob === 'number')
      .map((alt, altIndex) => ({
        id: index * 100 + altIndex,
        text: alt.token,
        probability: Math.exp(alt.logprob as number),
      }))
  })
}

export function toProviderMessages(
  messages: { role: string; content: string }[],
): { role: 'system' | 'user' | 'assistant'; content: string }[] {
  return messages.map((message) => ({
    role: message.role === 'system' || message.role === 'assistant' ? message.role : 'user',
    content: message.role === 'memory' ? `[memory]\n${message.content}` : message.content,
  }))
}
