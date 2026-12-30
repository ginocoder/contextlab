import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { simpleDropReasons, simpleLive, simpleRoles } from '../../fixtures/simple'
import type { ChatMessage, RankedProb, Tokenizer, TokenSpan, WindowFit } from '../../sim/types'
import { STOP_TOKEN_ID } from '../../sim/types'
import { logprobBars, toProviderMessages, type LiveCompleteRequest, type LiveCompleteResult } from '../liveClient'
import { useLiveSession } from '../liveSession'
import type { Concept, ConceptInputs } from '../sharedState'

export interface LessonProps<C extends Concept> {
  tokenizer: Tokenizer
  inputs: ConceptInputs[C]
  update: (next: ConceptInputs[C]) => void
  examples: ComponentChildren
  live: boolean
}

export function LessonBody({ controls, children }: { controls: ComponentChildren; children: ComponentChildren }) {
  return (
    <>
      <div class="simple-controls">{controls}</div>
      <div class="simple-result" aria-label="Result" role="region">
        {children}
      </div>
    </>
  )
}

export function Note({ children }: { children: ComponentChildren }) {
  return <p class="simple-note">{children}</p>
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function show(text: string) {
  return text.replace(/\n/g, '↵') || '·'
}

/** Merge tokens that split one character so learners see the character, not raw bytes. */
export function TokenPieces({ text, tokens }: { text: string; tokens: TokenSpan[] }) {
  const pieces: { start: number; end: number; count: number }[] = []
  for (const t of tokens) {
    const last = pieces[pieces.length - 1]
    if (last && t.start < last.end) {
      last.end = Math.max(last.end, t.end)
      last.count++
    } else pieces.push({ start: t.start, end: t.end, count: 1 })
  }
  return (
    <div class="simple-tokens">
      {pieces.map((p, i) => (
        <span key={i} class="simple-token">
          {show(text.slice(p.start, p.end))}
          {p.count > 1 && <small> ×{p.count}</small>}
        </span>
      ))}
    </div>
  )
}

export function ChanceBars({ bars }: { bars: RankedProb[] }) {
  return (
    <div class="bars simple-bars">
      {bars.map((b) => (
        <div key={b.id} class="bar-row">
          <span>{b.id === STOP_TOKEN_ID ? '(stop)' : show(b.text.trim())}</span>
          <span class="track">
            <i style={{ width: `${Math.min(100, b.probability * 100)}%` }} />
          </span>
          <span>{(b.probability * 100).toFixed(0)}%</span>
        </div>
      ))}
    </div>
  )
}

export function dropReason(reason: string) {
  return simpleDropReasons[reason] ?? 'there was no room left'
}

export function MessageList({ messages, fit, live }: { messages: ChatMessage[]; fit: WindowFit; live: boolean }) {
  return (
    <ol class="simple-messages">
      {messages.map((m) => {
        const drop = fit.drops.find((d) => d.messageId === m.id)
        return (
          <li key={m.id} class={`msg ${m.role}${drop ? ' simple-dropped' : ''}`}>
            <div class="role">{simpleRoles[m.role]}</div>
            <div class="simple-msg-text">{m.content}</div>
            {drop && (
              <div class="reason">
                Removed{live ? ' on the app side' : ''}: {dropReason(drop.reason)}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function WindowMeter({ fit }: { fit: WindowFit }) {
  const size = Math.max(1, fit.windowSize)
  return (
    <div>
      <p>
        <strong>
          {fit.used} of {fit.budget} tokens used
        </strong>
        , with {fit.replyReserve} saved for the reply.
      </p>
      <div class="budget" aria-hidden="true">
        {fit.kept.map((m) => (
          <div key={m.id} class={`seg ${m.role}`} style={{ width: `${(m.tokens.length / size) * 100}%` }} />
        ))}
        <div class="seg reserve" style={{ width: `${(fit.replyReserve / size) * 100}%`, marginLeft: 'auto' }} />
      </div>
    </div>
  )
}

export function liveRequest(
  messages: { role: string; content: string }[],
  opts: { temperature?: number; topP?: number | null; seed: number; maxTokens?: number },
): LiveCompleteRequest {
  return {
    messages: toProviderMessages(messages),
    temperature: opts.temperature ?? 0.7,
    top_p: opts.topP ?? 0.9,
    seed: opts.seed,
    max_tokens: opts.maxTokens ?? 32,
    logprobs: true,
  }
}

/** Live reply panel. It only ever renders provider data or an explicit error. */
export function SimpleLive({ request, chart = true }: { request: LiveCompleteRequest; chart?: boolean }) {
  const live = useLiveSession()
  const key = JSON.stringify(request)
  const [state, setState] = useState<{ key: string; result?: LiveCompleteResult; error?: string } | null>(null)
  const [step, setStep] = useState(0)
  const runId = useRef(0)
  useEffect(() => {
    runId.current++
    setState(null)
  }, [key])

  async function run() {
    const id = ++runId.current
    setStep(0)
    setState({ key })
    try {
      const result = await live.run(request)
      if (id === runId.current) setState({ key, result })
    } catch (err) {
      if (id === runId.current) setState({ key, error: (err instanceof Error && err.message) || 'The request failed.' })
    }
  }

  const current = state?.key === key ? state : null
  const result = current?.result ?? null
  const error = current?.error ?? null
  const pending = Boolean(current && !result && !error)
  const empty = request.messages.every((m) => !m.content.trim())
  const charts = result ? logprobBars(result.logprobs).filter((bars) => bars.length > 0) : []
  const bars = charts[Math.min(step, charts.length - 1)]

  return (
    <div class="simple-live">
      <button
        type="button"
        class="primary"
        disabled={pending || empty}
        onClick={() => void run()}
      >
        Ask the live model
      </button>
      {pending && <p role="status">Waiting for the live model…</p>}
      {error && (
        <p class="live-error" role="alert">
          Live error: {error}
        </p>
      )}
      {!pending && !error && !result && <p class="small">No Live reply yet.</p>}
      {result && (
        <>
          <p class="simple-reply">
            <span class="badge live">Live</span> <strong>{result.text || '(empty reply)'}</strong>
          </p>
          {result.usage ? (
            <p class="small">
              Provider usage: {result.usage.prompt_tokens ?? '?'} tokens in, {result.usage.completion_tokens ?? '?'} out,{' '}
              {result.usage.total_tokens ?? '?'} total.
            </p>
          ) : (
            <p class="small">The provider did not return usage.</p>
          )}
        </>
      )}
      {chart && !result && !error && <p class="small">{simpleLive.waiting}</p>}
      {chart && result && !bars && <p class="small">{simpleLive.noLogprobs}</p>}
      {chart && bars && (
        <div>
          <h4>Chances reported by the provider for token {Math.min(step, charts.length - 1) + 1}</h4>
          <ChanceBars bars={bars} />
          {charts.length > 1 && (
            <button type="button" onClick={() => setStep((step + 1) % charts.length)}>
              Next token
            </button>
          )}
        </div>
      )}
      <p class="small">{simpleLive.seed}</p>
    </div>
  )
}
