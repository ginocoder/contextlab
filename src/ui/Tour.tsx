import { useEffect, useState } from 'preact/hooks'
import { pipelinePresets, tourStops, type TourStop } from '../fixtures'
import type { Tokenizer } from '../sim/types'
import { TokenLab } from './labs/TokenLab'
import { WindowLab } from './labs/WindowLab'
import { MemoryLab } from './labs/MemoryLab'
import { OrderLab } from './labs/OrderLab'
import { SampleLab } from './labs/SampleLab'
import { PipelineView } from './PipelineView'

export function Tour({
  tokenizer,
  onBudget,
  onSkip,
  onStop,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  onSkip: () => void
  onStop?: (stop: TourStop) => void
}) {
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const stop = tourStops[i]!
  useEffect(() => {
    onStop?.(stop)
  }, [stop, onStop])

  function go(next: number) {
    setI(next)
    setPicked(null)
  }

  return (
    <section>
      <h2>
        Tour · stop {i + 1} of {tourStops.length}: {stop.title}
      </h2>
      <p>{stop.teach}</p>
      <div class="row-controls">
        <button type="button" onClick={onSkip}>
          Skip tour
        </button>
        <button type="button" disabled={i === 0} onClick={() => go(i - 1)}>
          Back
        </button>
        <button type="button" disabled={i === tourStops.length - 1} onClick={() => go(i + 1)}>
          Next
        </button>
      </div>
      {stop.lab === 'tokenization' && (
        <TokenLab key={stop.id} tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      {stop.lab === 'windows' && (
        <WindowLab key={stop.id} tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      {stop.lab === 'memory' && (
        <MemoryLab key={stop.id} tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      {stop.lab === 'ordering' && (
        <OrderLab key={stop.id} tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      {stop.lab === 'sampling' && (
        <SampleLab key={stop.id} tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      {stop.lab === 'pipeline' && (
        <PipelineView tokenizer={tokenizer} onBudget={onBudget} initialPreset={stop.presetId} />
      )}
      <div class="panel tour-q">
        <h3>Check</h3>
        <p>{stop.question}</p>
        {stop.choices.map((c, idx) => {
          const state = picked == null ? '' : idx === stop.answer ? ' correct' : picked === idx ? ' wrong' : ''
          return (
            <button key={c} type="button" class={state} onClick={() => setPicked(idx)}>
              {c}
            </button>
          )
        })}
        {picked != null && (
          <p>{picked === stop.answer ? 'Correct.' : 'Not quite — the highlighted choice is the classroom answer.'}</p>
        )}
      </div>
      <p class="small">
        This stop loads preset <code>{stop.presetId}</code>
        {stop.lab === 'pipeline' ? ` (${pipelinePresets.find((p) => p.id === stop.presetId)?.name})` : ''}.
      </p>
    </section>
  )
}
