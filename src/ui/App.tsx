import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { FIXTURE_SEED, FIXTURE_VERSION, type TourStop } from '../fixtures'
import { loadCl100k } from '../sim/cl100k'
import type { Tokenizer } from '../sim/types'
import { TOKENIZER_LABEL } from '../sim/types'
import { TokenLab } from './labs/TokenLab'
import { WindowLab } from './labs/WindowLab'
import { MemoryLab } from './labs/MemoryLab'
import { OrderLab } from './labs/OrderLab'
import { SampleLab } from './labs/SampleLab'
import { PipelineView } from './PipelineView'
import { Tour } from './Tour'
import { LiveSessionProvider, useLiveSession } from './liveSession'
import { ModeSwitch } from './ModeSwitch'
import { inputsFromPreset, type Concept, type ConceptInputs, type LabSync } from './sharedState'
import { initialSimpleInputs, SimpleView, type CheckAnswers, type SlidePositions } from './simple/SimpleView'
import { readViewMode, saveViewMode, type ViewMode } from './viewMode'
import './styles.css'
import './simple/simple.css'

type View = Concept | 'tour'
type Reported = { [C in Concept]?: ConceptInputs[C] }

const LAB_NAV: { id: View; label: string }[] = [
  { id: 'tokenization', label: 'Tokenization' },
  { id: 'windows', label: 'Context Windows' },
  { id: 'memory', label: 'Memory Retrieval' },
  { id: 'ordering', label: 'Prompt Ordering' },
  { id: 'sampling', label: 'Sampling' },
]

function AppShell() {
  const live = useLiveSession()
  const [tokenizer, setTokenizer] = useState<Tokenizer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>('tokenization')
  const [used, setUsed] = useState(0)
  const [budget, setBudget] = useState(48)

  const [mode, setMode] = useState<ViewMode>(readViewMode)
  const [concept, setConcept] = useState<Concept>('tokenization')
  const [simpleInputs, setSimpleInputs] = useState<ConceptInputs>(initialSimpleInputs)
  const [answers, setAnswers] = useState<CheckAnswers>({})
  const [slides, setSlides] = useState<SlidePositions>({})
  // Inputs handed to the Advanced lab opened by a switch. Cleared on the next lab change.
  const [handoff, setHandoff] = useState<Reported>({})
  const reported = useRef<Reported>({})

  const sync = useMemo(() => {
    const make = <C extends Concept>(c: C): LabSync<C> => ({
      initial: handoff[c],
      report: (inputs) => {
        reported.current[c] = inputs
      },
    })
    return {
      tokenization: make('tokenization'),
      windows: make('windows'),
      memory: make('memory'),
      ordering: make('ordering'),
      sampling: make('sampling'),
      pipeline: make('pipeline'),
    }
  }, [handoff])

  const tourStop = useRef<TourStop | null>(null)
  const onTourStop = useCallback((stop: TourStop) => {
    tourStop.current = stop
  }, [])

  function openView(next: View) {
    if (next !== view) {
      reported.current = {}
      setHandoff({})
    }
    setView(next)
  }

  function switchMode(next: ViewMode) {
    if (next === mode) return
    if (next === 'advanced') {
      reported.current = { [concept]: simpleInputs[concept] }
      setHandoff({ [concept]: simpleInputs[concept] })
      setView(concept)
    } else if (view === 'tour') {
      const stop = tourStop.current
      if (stop) {
        setConcept(stop.lab)
        setSimpleInputs((prev) => ({ ...prev, [stop.lab]: inputsFromPreset[stop.lab](stop.presetId) }))
      }
    } else {
      const latest = reported.current[view]
      setConcept(view)
      if (latest) setSimpleInputs((prev) => ({ ...prev, [view]: latest }))
    }
    if (next === 'simple') {
      const target = view === 'tour' ? tourStop.current?.lab : view
      // A lesson first reached from Advanced opens on its controls, where the carried inputs show.
      if (target) setSlides((prev) => (prev[target] == null ? { ...prev, [target]: 1 } : prev))
    }
    saveViewMode(next)
    setMode(next)
  }

  useEffect(() => {
    loadCl100k()
      .then(setTokenizer)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  const onBudget = useCallback((nextUsed: number, nextBudget: number) => {
    setUsed((prev) => (prev === nextUsed ? prev : nextUsed))
    setBudget((prev) => (prev === nextBudget ? prev : nextBudget))
  }, [])

  if (error) return <p class="loading">Tokenizer failed: {error}</p>
  if (!tokenizer) return <p class="loading">Loading {TOKENIZER_LABEL}…</p>

  const badge = live.mode === 'simulation' ? 'Simulation' : 'Live API'
  const simple = mode === 'simple'

  return (
    <div class="shell">
      <header class="top">
        <div class="top-main">
          <div class="brand">PromptStepLab</div>
          <div class="mode-row">
            <span class={`badge${live.mode === 'simulation' ? '' : ' live'}`}>{badge}</span>
            <ModeSwitch mode={mode} onChange={switchMode} />
          </div>
        </div>
        {simple && live.status.liveAvailable && (
          <div class="simple-live-toggle">
            <label>
              <input
                type="checkbox"
                checked={live.enabled}
                onChange={(e) => live.setEnabled((e.target as HTMLInputElement).checked)}
              />{' '}
              Live mode
            </label>
            <span class="small">
              {live.enabled ? 'Replies come from a live AI provider when you ask.' : 'Off. Turn on to ask a live AI provider.'}
            </span>
          </div>
        )}
        {!simple && (
          <div class="meta">
            <span>
              <strong>{TOKENIZER_LABEL}</strong>
            </span>
            <span>
              Seed <strong>{FIXTURE_SEED}</strong>
            </span>
            <span>
              Fixtures <strong>{FIXTURE_VERSION}</strong>
            </span>
            <span>
              Used / budget <strong>{used}</strong> / <strong>{budget}</strong>
            </span>
          </div>
        )}
      </header>
      {simple ? (
        <SimpleView
          tokenizer={tokenizer}
          concept={concept}
          inputs={simpleInputs}
          answers={answers}
          slides={slides}
          live={live.enabled}
          onConcept={setConcept}
          onInputs={setSimpleInputs}
          onAnswer={(key, choice) => setAnswers((prev) => ({ ...prev, [key]: choice }))}
          onSlide={(c, slide) => setSlides((prev) => ({ ...prev, [c]: slide }))}
          onFullLab={() => switchMode('advanced')}
        />
      ) : (
        <>
          <div class="live-bar panel">
            <label>
              <input
                type="checkbox"
                checked={live.enabled}
                disabled={!live.status.liveAvailable}
                onChange={(e) => live.setEnabled((e.target as HTMLInputElement).checked)}
              />{' '}
              Live mode
            </label>
            <label>
              <input
                type="checkbox"
                checked={live.compare}
                disabled={!live.enabled}
                onChange={(e) => live.setCompare((e.target as HTMLInputElement).checked)}
              />{' '}
              Compare Simulation and Live
            </label>
            {!live.status.liveAvailable && (
              <p class="small">Simulation needs no key. Live stays off until a local server reports that Live is available.</p>
            )}
            {live.status.liveAvailable && live.mode === 'simulation' && (
              <p class="small">Live is available on this origin. Simulation stays the default and needs no key.</p>
            )}
            {live.mode !== 'simulation' && (
              <p class="small">
                Live output is labeled Live. Simulation probabilities stay out of Live-only views.
                {live.status.model ? ` Model ${live.status.model}.` : ''}
              </p>
            )}
          </div>
          <nav class="nav" aria-label="Labs and Pipeline">
            {LAB_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={view === item.id ? 'page' : undefined}
                onClick={() => openView(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button type="button" aria-current={view === 'pipeline' ? 'page' : undefined} onClick={() => openView('pipeline')}>
              Pipeline
            </button>
            <button type="button" aria-current={view === 'tour' ? 'page' : undefined} onClick={() => openView('tour')}>
              Tour
            </button>
          </nav>
          {view === 'tokenization' && <TokenLab tokenizer={tokenizer} onBudget={onBudget} sync={sync.tokenization} />}
          {view === 'windows' && <WindowLab tokenizer={tokenizer} onBudget={onBudget} sync={sync.windows} />}
          {view === 'memory' && <MemoryLab tokenizer={tokenizer} onBudget={onBudget} sync={sync.memory} />}
          {view === 'ordering' && <OrderLab tokenizer={tokenizer} onBudget={onBudget} sync={sync.ordering} />}
          {view === 'sampling' && <SampleLab tokenizer={tokenizer} onBudget={onBudget} sync={sync.sampling} />}
          {view === 'pipeline' && <PipelineView tokenizer={tokenizer} onBudget={onBudget} sync={sync.pipeline} />}
          {view === 'tour' && (
            <Tour tokenizer={tokenizer} onBudget={onBudget} onSkip={() => openView('tokenization')} onStop={onTourStop} />
          )}
        </>
      )}
    </div>
  )
}

export function App() {
  return (
    <LiveSessionProvider>
      <AppShell />
    </LiveSessionProvider>
  )
}
