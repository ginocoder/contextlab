import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { RankedProb, TokenSpan } from '../sim/types'

export function Callout({
  title,
  children,
  honesty,
}: {
  title: string
  children: ComponentChildren
  honesty?: boolean
}) {
  return (
    <aside class={`callout${honesty ? ' honesty' : ''}`}>
      <strong>{title}</strong>
      <div>{children}</div>
    </aside>
  )
}

export function ForYourCode({ children }: { children: ComponentChildren }) {
  return <Callout title="For your code">{children}</Callout>
}

export function PresetBar<T extends { id: string; name: string }>({
  presets,
  active,
  onPick,
}: {
  presets: T[]
  active: string
  onPick: (id: string) => void
}) {
  return (
    <div class="presets" role="group" aria-label="Presets">
      {presets.map((p) => (
        <button key={p.id} type="button" aria-pressed={p.id === active} onClick={() => onPick(p.id)}>
          {p.name}
        </button>
      ))}
    </div>
  )
}

export function TokenChips({
  tokens,
  active,
  onHover,
}: {
  tokens: TokenSpan[]
  active: number | null
  onHover: (i: number | null) => void
}) {
  return (
    <div class="chips">
      {tokens.map((t, i) => (
        <button
          key={`${t.id}-${i}`}
          type="button"
          class={`chip${active === i ? ' active' : ''}`}
          onMouseEnter={() => onHover(i)}
          onMouseLeave={() => onHover(null)}
          onFocus={() => onHover(i)}
          onBlur={() => onHover(null)}
        >
          {visible(t.text)}
          <span class="id">
            #{t.id} · {t.start}–{t.end}
          </span>
        </button>
      ))}
    </div>
  )
}

export function visible(text: string): string {
  return text.replace(/ /g, '·').replace(/\n/g, '↵')
}

export function ProbBars({ bars, chosenId }: { bars: RankedProb[]; chosenId?: number }) {
  const max = Math.max(...bars.map((b) => b.probability), 0.0001)
  return (
    <div class="bars">
      {bars.map((b) => (
        <div key={b.id} class={`bar-row${chosenId === b.id ? ' chosen' : ''}`}>
          <span>
            {visible(b.text)} #{b.id}
          </span>
          <span class="track">
            <i style={{ width: `${(b.probability / max) * 100}%` }} />
          </span>
          <span>{(b.probability * 100).toFixed(1)}%</span>
        </div>
      ))}
    </div>
  )
}

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

export function wordCount(text: string): number {
  const m = text.trim().match(/\S+/g)
  return m ? m.length : 0
}
