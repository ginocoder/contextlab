import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { samplingPresets } from '../../fixtures'
import { mulberry32 } from '../../sim/prng'
import { sampleStep } from '../../sim/sample'
import { teachingDistribution } from '../../sim/teaching'
import type { SampleParams, SampleStep, Tokenizer } from '../../sim/types'
import { DEFAULT_SEED, STOP_TOKEN_ID } from '../../sim/types'
import { Callout, ForYourCode, PresetBar, ProbBars } from '../bits'

export function SampleLab({
  tokenizer,
  onBudget,
  initialPreset,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
}) {
  const start = samplingPresets.find((p) => p.id === initialPreset) ?? samplingPresets[0]!
  const [presetId, setPresetId] = useState(start.id)
  const preset = samplingPresets.find((p) => p.id === presetId) ?? samplingPresets[0]!
  const [params, setParams] = useState<SampleParams>(start.sample)
  const [seed, setSeed] = useState(start.seed)
  const [generated, setGenerated] = useState('')
  const [history, setHistory] = useState<SampleStep[]>([])
  const rngRef = useRef(mulberry32(start.seed))

  const dist = useMemo(
    () =>
      teachingDistribution({
        tokenizer,
        context: preset.prompt,
        generated,
        script: preset.script,
      }),
    [tokenizer, preset, generated],
  )
  const preview = useMemo(
    () => sampleStep(dist.candidates, params, () => 0, history.length),
    [dist, params, history.length],
  )
  const bars = preview.afterTemperature.slice(0, 12).map((bar) => {
    const live = preview.afterTopP.find((x) => x.id === bar.id)
    return { ...bar, probability: live?.probability ?? 0 }
  })
  useEffect(() => {
    onBudget(history.length, 16)
  }, [history.length, onBudget])

  function applySeed(next: number) {
    setSeed(next)
    rngRef.current = mulberry32(next)
    setGenerated('')
    setHistory([])
  }

  function reset() {
    applySeed(seed)
  }

  function newSeed() {
    applySeed((seed + 1) >>> 0 || 1)
  }

  function stepOnce() {
    const step = sampleStep(dist.candidates, params, rngRef.current, history.length)
    setHistory((h) => [...h, step])
    if (step.chosen.id !== STOP_TOKEN_ID) setGenerated((g) => g + tokenizer.decode([step.chosen.id]))
  }

  function run() {
    let g = generated
    const next = [...history]
    for (let i = 0; i < 16; i++) {
      const d = teachingDistribution({ tokenizer, context: preset.prompt, generated: g, script: preset.script })
      const step = sampleStep(d.candidates, params, rngRef.current, next.length)
      next.push(step)
      if (step.chosen.id === STOP_TOKEN_ID) break
      g += tokenizer.decode([step.chosen.id])
    }
    setHistory(next)
    setGenerated(g)
  }

  return (
    <section>
      <h2>Sampling</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={samplingPresets}
        active={preset.id}
        onPick={(id) => {
          const next = samplingPresets.find((p) => p.id === id)!
          setPresetId(id)
          setParams(next.sample)
          applySeed(next.seed)
        }}
      />
      <div class="row-controls">
        <label>
          Temperature{' '}
          <input
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={params.temperature}
            onInput={(e) => setParams({ ...params, temperature: Number((e.target as HTMLInputElement).value) })}
            style={{ width: '5rem' }}
          />
        </label>
        <label>
          Top-k{' '}
          <input
            type="number"
            min={1}
            max={12}
            value={params.topK ?? 8}
            onInput={(e) => setParams({ ...params, topK: Number((e.target as HTMLInputElement).value) })}
            style={{ width: '5rem' }}
          />
        </label>
        <label>
          Top-p{' '}
          <input
            type="number"
            min={0.1}
            max={1}
            step={0.05}
            value={params.topP ?? 1}
            onInput={(e) => setParams({ ...params, topP: Number((e.target as HTMLInputElement).value) })}
            style={{ width: '5rem' }}
          />
        </label>
        <label>
          Seed{' '}
          <input
            type="number"
            value={seed}
            onInput={(e) => applySeed(Number((e.target as HTMLInputElement).value) || DEFAULT_SEED)}
            style={{ width: '6rem' }}
          />
        </label>
        <button type="button" onClick={newSeed}>
          New seed
        </button>
        <button type="button" class="primary" onClick={stepOnce}>
          Step
        </button>
        <button type="button" onClick={run}>
          Run
        </button>
        <button type="button" onClick={reset}>
          Reset
        </button>
      </div>
      <div class="panel">
        <h3>Top teaching probabilities</h3>
        <p class="small">Bars update as temperature, top-k, and top-p change. Zero-height rows were cut.</p>
        <ProbBars bars={bars} chosenId={history.at(-1)?.chosen.id} />
      </div>
      <div class="panel">
        <h3>History tape · seed {seed}</h3>
        <p class="tape">{history.map((s) => s.chosen.text).join(' | ') || '—'}</p>
        <p>
          Live detokenization: <strong>{generated || '—'}</strong>
        </p>
      </div>
      <Callout title="Honesty" honesty>
        These bars are teaching probabilities from a classroom table, not a live model. Temperature 0 is greedy, with
        lowest token id winning ties. The PRNG is mulberry32. Default seed is {DEFAULT_SEED}.
      </Callout>
      <ForYourCode>
        Apply temperature, then top-k, then top-p, then renormalize. Keep the seed if you need a replayable classroom
        demo.
      </ForYourCode>
    </section>
  )
}
