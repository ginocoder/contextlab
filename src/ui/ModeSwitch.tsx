import { useRef } from 'preact/hooks'
import type { ViewMode } from './viewMode'

const OPTIONS: { id: ViewMode; label: string }[] = [
  { id: 'simple', label: 'Simple' },
  { id: 'advanced', label: 'Advanced' },
]

export function ModeSwitch({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const group = useRef<HTMLDivElement>(null)

  function onKeyDown(e: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const next: ViewMode = mode === 'simple' ? 'advanced' : 'simple'
    onChange(next)
    group.current?.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus()
  }

  return (
    <div class="mode-switch" role="radiogroup" aria-label="View mode" ref={group} onKeyDown={onKeyDown}>
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          data-mode={o.id}
          aria-checked={mode === o.id}
          tabIndex={mode === o.id ? 0 : -1}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
