import { useEffect, useMemo, useState } from 'preact/hooks'
import { pipelinePresets } from '../fixtures'
import { runPipeline } from '../sim/pipeline'
import { pipelineInputFromPreset } from '../fixtures/run'
import type { RetrievalInsert, Tokenizer } from '../sim/types'
import { Callout, ForYourCode, PresetBar, ProbBars, TokenChips, useDebounced } from './bits'

export function PipelineView({
  tokenizer,
  onBudget,
  initialPreset,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
}) {
  const [presetId, setPresetId] = useState(initialPreset ?? pipelinePresets[0]!.id)
  const preset = pipelinePresets.find((p) => p.id === presetId) ?? pipelinePresets[0]!
  const [text, setText] = useState(preset.userText)
  const [insert, setInsert] = useState<RetrievalInsert>(preset.insert)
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
