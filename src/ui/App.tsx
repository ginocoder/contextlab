import { useCallback, useEffect, useState } from 'preact/hooks'
import { FIXTURE_SEED, FIXTURE_VERSION } from '../fixtures'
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
import './styles.css'

type View =
  | 'tokenization'
  | 'windows'
  | 'memory'
  | 'ordering'
  | 'sampling'
  | 'pipeline'
  | 'tour'

const LAB_NAV: { id: View; label: string }[] = [
  { id: 'tokenization', label: 'Tokenization' },
  { id: 'windows', label: 'Context Windows' },
  { id: 'memory', label: 'Memory Retrieval' },
  { id: 'ordering', label: 'Prompt Ordering' },
  { id: 'sampling', label: 'Sampling' },
]

export function App() {
  const [tokenizer, setTokenizer] = useState<Tokenizer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>('tokenization')
  const [used, setUsed] = useState(0)
  const [budget, setBudget] = useState(48)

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

  return (
    <div class="shell">
      <header class="top">
        <div>
          <div class="brand">ContextLab</div>
          <span class="badge">Simulation</span>
        </div>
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
      </header>
      <nav class="nav" aria-label="Labs and Pipeline">
        {LAB_NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={view === item.id ? 'page' : undefined}
            onClick={() => setView(item.id)}
          >
            {item.label}
          </button>
        ))}
        <button type="button" aria-current={view === 'pipeline' ? 'page' : undefined} onClick={() => setView('pipeline')}>
          Pipeline
        </button>
        <button type="button" aria-current={view === 'tour' ? 'page' : undefined} onClick={() => setView('tour')}>
          Tour
        </button>
      </nav>
      {view === 'tokenization' && <TokenLab tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'windows' && <WindowLab tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'memory' && <MemoryLab tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'ordering' && <OrderLab tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'sampling' && <SampleLab tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'pipeline' && <PipelineView tokenizer={tokenizer} onBudget={onBudget} />}
      {view === 'tour' && <Tour tokenizer={tokenizer} onBudget={onBudget} onSkip={() => setView('tokenization')} />}
    </div>
  )
}
