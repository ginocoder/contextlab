import { useEffect, useMemo, useState } from 'preact/hooks'
import { pipelinePresets } from '../fixtures'
import { runPipeline } from '../sim/pipeline'
import { pipelineInputFromPreset } from '../fixtures/run'
import type { RetrievalInsert, Tokenizer } from '../sim/types'
import { Callout, ForYourCode, PresetBar, ProbBars, TokenChips, useDebounced } from './bits'
import { LiveHonestyNotes, LiveLogprobCharts, LiveOutput, useLiveCall } from './LiveBits'
import { toProviderMessages } from './liveClient'
import { useLiveSession } from './liveSession'
import { useLabReport, type LabSync } from './sharedState'

export function PipelineView(props: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'pipeline'>
}) {
  const live = useLiveSession()
  if (live.mode === 'compare') {
    return (
      <div class="split">
        <div>
          <h3>Simulation</h3>
          <PipelineSimulation {...props} />
        </div>
        <div>
          <h3>Live API</h3>
          <PipelineLive {...props} sync={undefined} />
        </div>
      </div>
    )
  }
  if (live.mode === 'live') return <PipelineLive {...props} />
  return <PipelineSimulation {...props} />
}

function PipelineLive({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'pipeline'>
}) {
  const [presetId, setPresetId] = useState(sync?.initial?.presetId ?? initialPreset ?? pipelinePresets[0]!.id)
  const preset = pipelinePresets.find((p) => p.id === presetId) ?? pipelinePresets[0]!
  const [text, setText] = useState(sync?.initial?.text ?? preset.userText)
  const [insert, setInsert] = useState<RetrievalInsert>(sync?.initial?.insert ?? preset.insert)
  useLabReport(sync, { presetId, text, insert })
  const debounced = useDebounced(text, 180)
  const call = useLiveCall()

  const result = useMemo(
    () =>
      runPipeline(
        {
          ...pipelineInputFromPreset(preset),
          userText: debounced,
          insert,
        },
        tokenizer,
      ),
    [preset, debounced, insert, tokenizer],
  )
  useEffect(() => {
    onBudget(result.window.used, result.window.budget)
  }, [result.window.used, result.window.budget, onBudget])
  const clearLive = call.clear
  useEffect(() => {
    clearLive()
  }, [presetId, debounced, insert, clearLive])

  return (
    <section>
      <h2>Full Pipeline</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={pipelinePresets}
        active={preset.id}
        onPick={(id) => {
          const next = pipelinePresets.find((p) => p.id === id)!
          setPresetId(id)
          setText(next.userText)
          setInsert(next.insert)
        }}
      />
      <label>
        Text in
        <textarea value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
      <div class="row-controls">
        <label>
          Retrieval insertion{' '}
          <select value={insert} onChange={(e) => setInsert((e.target as HTMLSelectElement).value as RetrievalInsert)}>
            <option value="after-system">after system</option>
            <option value="before-user">before user</option>
            <option value="after-user">after user</option>
          </select>
        </label>
        <button
          type="button"
          class="primary"
          disabled={call.pending}
          onClick={() =>
            call.run({
              messages: toProviderMessages(result.assembled.messages),
              temperature: preset.sample.temperature,
              top_p: preset.sample.topP ?? 1,
              seed: result.seed,
              max_tokens: preset.replyReserve,
              logprobs: true,
            })
          }
        >
          Run Live
        </button>
      </div>
      <p class="small">Top-k is not forwarded. This provider API does not accept top-k.</p>
      <p class="small">Provider seed repeatability is not guaranteed.</p>
      <div class="pipeline">
        <article class="stage">
          <h3>1. Text in</h3>
          <p>{result.userText}</p>
        </article>
        <article class="stage">
          <h3>2. Tokens · local cl100k_base</h3>
          <p class="small">Assembled prompt, including system, history, and retrieved chunks.</p>
          {result.assembledBeforeWindow.messages.map((m) => {
            const drop = result.window.drops.find((d) => d.messageId === m.id)
            const spans = result.window.kept.find((k) => k.id === m.id)?.tokens
              ?? result.window.dropped.find((k) => k.id === m.id)?.tokens
              ?? []
            return (
              <div key={m.id} class={drop ? 'dropped' : undefined}>
                <p class="small">
                  [{m.role}] {m.id}
                  {drop ? ` · dropped · app-side · ${drop.reason}` : ''}
                </p>
                <TokenChips tokens={spans} active={null} onHover={() => undefined} />
              </div>
            )
          })}
        </article>
        <article class="stage">
          <h3>3. Window check · app-side</h3>
          <p>
            {result.window.used}/{result.window.budget}
          </p>
          {result.window.drops.map((d) => (
            <p key={d.messageId} class="reason">
              Dropped {d.messageId} · app-side · {d.reason}
            </p>
          ))}
        </article>
        <article class="stage">
          <h3>4. Memory chunks · local retrieval</h3>
          <p>{result.chunkIds.join(', ') || 'none'}</p>
        </article>
        <article class="stage">
          <h3>5. Ordered messages</h3>
          {result.assembled.messages.map((m) => (
            <p key={m.id} class="small">
              [{m.role}] {m.content}
            </p>
          ))}
        </article>
        <article class="stage">
          <h3>6. Model step · Live</h3>
          <LiveLogprobCharts result={call.result} />
          {!call.result && !call.error && <p class="small">Probability chart stays hidden until Live logprobs return.</p>}
        </article>
        <article class="stage">
          <h3>7. Sample loop · Live</h3>
          <p class="small">The provider samples. This app does not replay a teaching tape in Live mode.</p>
        </article>
        <article class="stage">
          <h3>8. Text out · Live</h3>
          <LiveOutput result={call.result} error={call.error} pending={call.pending} />
        </article>
      </div>
      <LiveHonestyNotes tokenization windowDrops retrieval attention />
      <Callout title="Live internals" honesty>
        Tokenization, window drops, and retrieval stay local or app-side. Live text comes from the provider or an
        explicit error. Simulation teaching probabilities are not shown under a Live label.
      </Callout>
      <ForYourCode>
        Assemble locally, then send the kept messages. Record provider errors and usage. Do not treat missing logprobs
        as classroom bars.
      </ForYourCode>
    </section>
  )
}

function PipelineSimulation({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'pipeline'>
}) {
  const [presetId, setPresetId] = useState(sync?.initial?.presetId ?? initialPreset ?? pipelinePresets[0]!.id)
  const preset = pipelinePresets.find((p) => p.id === presetId) ?? pipelinePresets[0]!
  const [text, setText] = useState(sync?.initial?.text ?? preset.userText)
  const [insert, setInsert] = useState<RetrievalInsert>(sync?.initial?.insert ?? preset.insert)
  useLabReport(sync, { presetId, text, insert })
  const debounced = useDebounced(text, 180)

  const result = useMemo(
    () =>
      runPipeline(
        {
          ...pipelineInputFromPreset(preset),
          userText: debounced,
          insert,
        },
        tokenizer,
      ),
    [preset, debounced, insert, tokenizer],
  )
  useEffect(() => {
    onBudget(result.window.used, result.window.budget)
  }, [result.window.used, result.window.budget, onBudget])

  return (
    <section>
      <h2>Full Pipeline</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={pipelinePresets}
        active={preset.id}
        onPick={(id) => {
          const next = pipelinePresets.find((p) => p.id === id)!
          setPresetId(id)
          setText(next.userText)
          setInsert(next.insert)
        }}
      />
      <label>
        Text in
        <textarea value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
      <div class="row-controls">
        <label>
          Retrieval insertion{' '}
          <select value={insert} onChange={(e) => setInsert((e.target as HTMLSelectElement).value as RetrievalInsert)}>
            <option value="after-system">after system</option>
            <option value="before-user">before user</option>
            <option value="after-user">after user</option>
          </select>
        </label>
      </div>
      <div class="pipeline">
        <article class="stage">
          <h3>1. Text in</h3>
          <p>{result.userText}</p>
        </article>
        <article class="stage">
          <h3>2. Tokens</h3>
          <p class="small">Assembled prompt, including system, history, and retrieved chunks.</p>
          {result.assembledBeforeWindow.messages.map((m) => {
            const drop = result.window.drops.find((d) => d.messageId === m.id)
            const spans = result.window.kept.find((k) => k.id === m.id)?.tokens
              ?? result.window.dropped.find((k) => k.id === m.id)?.tokens
              ?? []
            return (
              <div key={m.id} class={drop ? 'dropped' : undefined}>
                <p class="small">
                  [{m.role}] {m.id}
                  {drop ? ` · dropped · ${drop.reason}` : ''}
                </p>
                <TokenChips tokens={spans} active={null} onHover={() => undefined} />
              </div>
            )
          })}
        </article>
        <article class="stage">
          <h3>3. Window check</h3>
          <p>
            {result.window.used}/{result.window.budget}
          </p>
          {result.window.drops.map((d) => (
            <p key={d.messageId} class="reason">
              Dropped {d.messageId} · {d.reason}
            </p>
          ))}
        </article>
        <article class="stage">
          <h3>4. Memory chunks</h3>
          <p>{result.chunkIds.join(', ') || 'none'}</p>
        </article>
        <article class="stage">
          <h3>5. Ordered messages</h3>
          {result.assembled.messages.map((m) => (
            <p key={m.id} class="small">
              [{m.role}] {m.content}
            </p>
          ))}
        </article>
        <article class="stage">
          <h3>6. Model step</h3>
          <p class="small">{result.teaching[0]?.source}</p>
          {result.bars[0] && <ProbBars bars={result.bars[0].slice(0, 8)} />}
        </article>
        <article class="stage">
          <h3>7. Sample loop</h3>
          <p class="tape">{result.steps.map((s) => s.chosen.text).join(' | ')}</p>
        </article>
        <article class="stage">
          <h3>8. Text out</h3>
          <p>
            <strong>{result.outputText || '—'}</strong>
          </p>
          <p class="small">Live detokenization of sampled token ids.</p>
        </article>
      </div>
      <Callout title="Simulated internals" honesty>
        Teaching probabilities, local retrieval scorer, salience illustration, and open-ended simulation fallback.
        Nothing here is a live provider call.
      </Callout>
      <ForYourCode>
        Run the same stages in your app: tokenize, fit the window, retrieve, assemble, then sample. Log drops and
        keep a seed if the demo must replay.
      </ForYourCode>
    </section>
  )
}
