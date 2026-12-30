import { useEffect, useMemo, useState } from 'preact/hooks'
import { windowPresets } from '../../fixtures'
import { densityCells, fitWindow } from '../../sim/window'
import type { Role, Tokenizer, WindowFit, WindowPolicy } from '../../sim/types'
import { Callout, ForYourCode, PresetBar, TokenChips } from '../bits'
import { LiveHonestyNotes } from '../LiveBits'
import { useLiveSession } from '../liveSession'
import { useLabReport, type LabSync } from '../sharedState'

const POLICIES: { id: WindowPolicy; label: string }[] = [
  { id: 'drop-oldest-history', label: 'drop oldest history' },
  { id: 'drop-from-start', label: 'drop from the start (naive truncation)' },
  { id: 'drop-memory-first', label: 'drop retrieved memory first, then oldest history' },
]

const ROLE_COLOR: Record<Role, string> = {
  system: 'var(--sys)',
  user: 'var(--user)',
  assistant: 'var(--asst)',
  memory: 'var(--mem)',
}

function PolicyFit({
  title,
  fit,
  messages,
  appSide,
}: {
  title: string
  fit: WindowFit
  messages: { id: string; role: string; content: string }[]
  appSide?: boolean
}) {
  const tokenized = new Map([...fit.kept, ...fit.dropped].map((m) => [m.id, m]))
  const dropById = new Map(fit.drops.map((d) => [d.messageId, d]))
  return (
    <div class="panel">
      <h3>
        {title} · {fit.used} / {fit.budget}
      </h3>
      {messages.map((m) => {
        const drop = dropById.get(m.id)
        const spans = tokenized.get(m.id)?.tokens ?? []
        return (
          <article key={m.id} class={`msg ${m.role}${drop ? ' dropped' : ''}`}>
            <div class="role">{m.role}</div>
            <div>{m.content}</div>
            <div class={drop ? 'dropped-tokens' : 'kept-tokens'} aria-label={drop ? 'Dropped tokens' : 'Kept tokens'}>
              <TokenChips tokens={spans} active={null} onHover={() => undefined} />
            </div>
            {drop && (
              <div class="reason">
                Dropped{appSide ? ' · app-side' : ''} · {drop.reason} · {drop.tokenCount} tokens
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}

export function WindowLab({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'windows'>
}) {
  const live = useLiveSession()
  const start = windowPresets.find((p) => p.id === (sync?.initial?.presetId ?? initialPreset)) ?? windowPresets[1]!
  const [presetId, setPresetId] = useState(start.id)
  const preset = windowPresets.find((p) => p.id === presetId) ?? windowPresets[0]!
  const [policy, setPolicy] = useState<WindowPolicy>(sync?.initial?.policy ?? start.policy)
  useLabReport(sync, { presetId, policy })
  const fit = useMemo(
    () => fitWindow(preset.messages, tokenizer, { ...preset, policy }),
    [preset, tokenizer, policy],
  )
  const comparisons = useMemo(
    () =>
      POLICIES.map((p) => ({
        ...p,
        fit: fitWindow(preset.messages, tokenizer, { ...preset, policy: p.id }),
      })),
    [preset, tokenizer],
  )
  const density = useMemo(() => densityCells(preset.messages, tokenizer, 16), [preset, tokenizer])
  useEffect(() => {
    onBudget(fit.used, fit.budget)
  }, [fit.used, fit.budget, onBudget])

  return (
    <section>
      <h2>Context Windows</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={windowPresets}
        active={preset.id}
        onPick={(id) => {
          const next = windowPresets.find((p) => p.id === id)!
          setPresetId(id)
          setPolicy(next.policy)
        }}
      />
      <div class="row-controls">
        <label>
          Policy{' '}
          <select value={policy} onChange={(e) => setPolicy((e.target as HTMLSelectElement).value as WindowPolicy)}>
            {POLICIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="panel">
        <h3>
          Budget bar · {fit.used} / {fit.budget} prompt tokens · reserve {fit.replyReserve} of {fit.windowSize}
        </h3>
        <div class="budget" aria-label="Role-colored budget bar">
          {fit.kept.map((m) => (
            <div
              key={m.id}
              class={`seg ${m.role}`}
              style={{ width: `${(m.tokens.length / fit.windowSize) * 100}%` }}
              title={`${m.role} ${m.tokens.length}`}
            />
          ))}
          <div class="seg reserve" style={{ width: `${(fit.replyReserve / fit.windowSize) * 100}%` }} title="reply reserve" />
        </div>
        <div class="legend">
          <span>
            <i class="swatch" style={{ background: 'var(--sys)' }} />
            system
          </span>
          <span>
            <i class="swatch" style={{ background: 'var(--user)' }} />
            user
          </span>
          <span>
            <i class="swatch" style={{ background: 'var(--asst)' }} />
            assistant
          </span>
          <span>
            <i class="swatch" style={{ background: 'var(--mem)' }} />
            memory
          </span>
          <span>
            <i class="swatch" style={{ background: '#d6d3d1' }} />
            reply reserve
          </span>
        </div>
        {density.totalTokens > 256 && (
          <div>
            <p class="small">
              Density bar (shown above 256 tokens). Each cell is a real 16-token slice of the engine transcript.
            </p>
            <div class="density" aria-label="Density bar">
              {density.cells.map((cell) => (
                <i
                  key={cell.index}
                  class={cell.dominantRole ?? undefined}
                  style={{
                    width: `${100 / density.cells.length}%`,
                    opacity: cell.tokenCount / 16,
                    background: cell.dominantRole ? ROLE_COLOR[cell.dominantRole] : '#0f766e',
                  }}
                  title={`slice ${cell.index + 1}: ${cell.tokenCount} tokens · system ${cell.roles.system} · user ${cell.roles.user} · assistant ${cell.roles.assistant} · memory ${cell.roles.memory}`}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      {preset.id === 'win-policy-compare' ? (
        <div class="split">
          {comparisons.map((c) => (
            <PolicyFit
              key={c.id}
              title={c.label}
              fit={c.fit}
              messages={preset.messages}
              appSide={live.mode !== 'simulation'}
            />
          ))}
        </div>
      ) : (
        <PolicyFit title="Messages" fit={fit} messages={preset.messages} appSide={live.mode !== 'simulation'} />
      )}
      <LiveHonestyNotes windowDrops tokenization />
      <Callout title="Honesty" honesty>
        Dropped text is gone from the prompt. The model cannot see dimmed turns, even if they still appear on this
        teaching screen. Naive truncation from the start can delete the system prompt.
      </Callout>
      <ForYourCode>
        Keep a running token count, reserve room for the reply, and log every eviction. Default classroom policy is
        drop-oldest-history. Compare it with naive truncation from the start, and with dropping retrieved memory first.
      </ForYourCode>
    </section>
  )
}
