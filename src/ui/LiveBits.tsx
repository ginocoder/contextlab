import { useCallback, useState } from 'preact/hooks'
import type { RankedProb } from '../sim/types'
import { Callout, ProbBars } from './bits'
import { logprobBars, type LiveCompleteResult, type LiveUsage } from './liveClient'
import { useLiveSession } from './liveSession'

export function LiveHonestyNotes({
  tokenization,
  windowDrops,
  retrieval,
  attention,
}: {
  tokenization?: boolean
  windowDrops?: boolean
  retrieval?: boolean
  attention?: boolean
}) {
  const live = useLiveSession()
  if (live.mode === 'simulation') return null
  return (
    <Callout title="Live missing internals" honesty>
      {tokenization && <p>Tokenization is local cl100k_base. Provider usage is shown when the API returns it.</p>}
      {windowDrops && <p>Window drops are app-side. The provider does not report which turns this app removed.</p>}
      {retrieval && <p>Retrieval is local. Scores come from the classroom scorer, not the provider.</p>}
      {attention && <p>Attention was not returned. The salience strip stays hidden in Live mode.</p>}
      <p>Provider seed repeatability is not guaranteed.</p>
    </Callout>
  )
}

export function LiveUsageLine({ usage }: { usage: LiveUsage | null | undefined }) {
  if (!usage) return <p class="small">Provider usage was not returned.</p>
  return (
    <p class="small">
      Provider usage · prompt {usage.prompt_tokens ?? '—'} · completion {usage.completion_tokens ?? '—'} · total{' '}
      {usage.total_tokens ?? '—'}
    </p>
  )
}

export function LiveLogprobCharts({ result }: { result: LiveCompleteResult | null }) {
  if (!result) return null
  if (!result.logprobs) {
    return <p class="small">Provider logprobs were not returned, so the probability chart is hidden.</p>
  }
  const charts = logprobBars(result.logprobs)
  return (
    <div>
      <h3>Provider logprobs</h3>
      {charts.map((bars, i) => (
        <div key={i} class="panel">
          <p class="small">Token {i + 1}</p>
          <ProbBars bars={bars as RankedProb[]} />
        </div>
      ))}
    </div>
  )
}

export function LiveOutput({
  result,
  error,
  pending,
}: {
  result: LiveCompleteResult | null
  error: string | null
  pending: boolean
}) {
  if (pending) return <p>Calling the live provider…</p>
  if (error) {
    return (
      <p class="live-error" role="alert">
        Live error: {error}
      </p>
    )
  }
  if (!result) return <p class="small">No Live output yet. Run Live to call the provider.</p>
  return (
    <div>
      <p>
        <span class="badge live">Live</span> <strong>{result.text || '—'}</strong>
      </p>
      <LiveUsageLine usage={result.usage} />
    </div>
  )
}

export function useLiveCall() {
  const live = useLiveSession()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<LiveCompleteResult | null>(null)

  async function run(body: Parameters<typeof live.run>[0]) {
    setPending(true)
    setError(null)
    setResult(null)
    try {
      const next = await live.run(body)
      setResult(next)
      return next
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      setResult(null)
      return null
    } finally {
      setPending(false)
    }
  }

  const clear = useCallback(() => {
    setPending(false)
    setError(null)
    setResult(null)
  }, [])

  return { pending, error, result, run, clear }
}
