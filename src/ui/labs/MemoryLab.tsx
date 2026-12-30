import { useEffect, useMemo, useState } from 'preact/hooks'
import { memoryPresets } from '../../fixtures'
import { assemble } from '../../sim/assemble'
import { retrieve } from '../../sim/retrieve'
import { fitWindow } from '../../sim/window'
import type { RetrievalInsert, Tokenizer } from '../../sim/types'
import { Callout, ForYourCode, PresetBar } from '../bits'
import { LiveHonestyNotes } from '../LiveBits'
import { useLiveSession } from '../liveSession'
import { useLabReport, type LabSync } from '../sharedState'

export function MemoryLab({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'memory'>
}) {
  const live = useLiveSession()
  const start = memoryPresets.find((p) => p.id === (sync?.initial?.presetId ?? initialPreset)) ?? memoryPresets[0]!
  const [presetId, setPresetId] = useState(start.id)
  const preset = memoryPresets.find((p) => p.id === presetId) ?? memoryPresets[0]!
  const [topK, setTopK] = useState(sync?.initial?.topK ?? start.topK)
  const [minScore, setMinScore] = useState(sync?.initial?.minScore ?? start.minScore)
  const [memoryOff, setMemoryOff] = useState(sync?.initial?.memoryOff ?? Boolean(start.memoryOff))
  const [insert, setInsert] = useState<RetrievalInsert>(sync?.initial?.insert ?? start.insert)
  useLabReport(sync, { presetId, topK, minScore, memoryOff, insert })
  const [open, setOpen] = useState<string | null>(null)

  const retrieval = useMemo(
    () => (memoryOff ? null : retrieve(preset.query, preset.store, topK, minScore)),
    [preset, topK, minScore, memoryOff],
  )
  const beforeMsgs = [
    { id: 'sys', role: 'system' as const, content: preset.system },
    ...preset.history,
    { id: 'user-latest', role: 'user' as const, content: preset.query },
  ]
  const before = useMemo(() => fitWindow(beforeMsgs, tokenizer), [beforeMsgs, tokenizer])
  const afterAssembled = useMemo(
    () => assemble(beforeMsgs, retrieval ? retrieval.hits.map((h) => h.chunk) : [], insert),
    [beforeMsgs, retrieval, insert],
  )
  const after = useMemo(() => fitWindow(afterAssembled.messages, tokenizer), [afterAssembled, tokenizer])
  useEffect(() => {
    onBudget(after.used, after.budget)
  }, [after.used, after.budget, onBudget])

  const ranked = retrieval?.ranked ?? preset.store.map((chunk) => ({
    chunk,
    score: 0,
    method: 'lexical-cosine' as const,
    sharedTerms: [] as string[],
    explanation: 'Memory is off, so this chunk was not scored for insertion.',
  }))
  const maxScore = Math.max(...ranked.map((h) => h.score), 0.0001)

  return (
    <section>
      <h2>Memory Retrieval</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={memoryPresets}
        active={preset.id}
        onPick={(id) => {
          const next = memoryPresets.find((p) => p.id === id)!
          setPresetId(id)
          setTopK(next.topK)
          setMinScore(next.minScore)
          setMemoryOff(Boolean(next.memoryOff))
          setInsert(next.insert)
        }}
      />
      <div class="panel">
        <h3>Store</h3>
        {preset.store.map((c) => (
          <article key={c.id} class="msg memory">
            <div class="role">{c.id}</div>
            <div>
              <strong>{c.title ?? c.id}</strong> — {c.text}
            </div>
          </article>
        ))}
      </div>
      <div class="row-controls">
        <label>
          Top-k{' '}
          <input
            type="number"
            min={0}
            max={preset.store.length}
            value={topK}
            onInput={(e) => setTopK(Number((e.target as HTMLInputElement).value) || 0)}
            style={{ width: '5rem' }}
          />
        </label>
        <label>
          Min score{' '}
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={minScore}
            onInput={(e) => setMinScore(Number((e.target as HTMLInputElement).value) || 0)}
            style={{ width: '5rem' }}
          />
        </label>
        <label>
          <input type="checkbox" checked={memoryOff} onChange={(e) => setMemoryOff((e.target as HTMLInputElement).checked)} />{' '}
          Memory off
        </label>
        <label>
          Insert{' '}
          <select value={insert} onChange={(e) => setInsert((e.target as HTMLSelectElement).value as RetrievalInsert)}>
            <option value="after-system">after system</option>
            <option value="before-user">before user</option>
            <option value="after-user">after user</option>
          </select>
        </label>
      </div>
      <div class="panel">
        <h3>Scores · local retrieval scorer{live.mode !== 'simulation' ? ' · local' : ''}</h3>
        <p class="small">Query: {preset.query}</p>
        {ranked.map((h) => (
          <div key={h.chunk.id} class="msg">
            <div class="row" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>
                {h.chunk.id} · {h.score.toFixed(3)} · {h.method}
              </strong>
              <button type="button" onClick={() => setOpen(open === h.chunk.id ? null : h.chunk.id)}>
                Why this score
              </button>
            </div>
            <div class="scorebar">
              <i style={{ width: `${(h.score / maxScore) * 100}%` }} />
            </div>
            {open === h.chunk.id && <p>{h.explanation}</p>}
          </div>
        ))}
      </div>
      <div class="split">
        <div class="panel">
          <h3>
            Before insertion · {before.used}/{before.budget}
          </h3>
          {before.kept.map((m) => (
            <article key={m.id} class={`msg ${m.role}`}>
              <div class="role">{m.role}</div>
              {m.content}
            </article>
          ))}
        </div>
        <div class="panel">
          <h3>
            After insertion · {after.used}/{after.budget}
          </h3>
          {afterAssembled.messages.map((m) => {
            const dropped = after.drops.find((d) => d.messageId === m.id)
            return (
              <article key={m.id} class={`msg ${m.role}${dropped ? ' dropped' : ''}`}>
                <div class="role">{m.role}</div>
                {m.content}
                {dropped && (
                  <div class="reason">
                    Dropped{live.mode !== 'simulation' ? ' · app-side' : ''} · {dropped.reason}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </div>
      {preset.honesty && (
        <Callout title="Paraphrase honesty" honesty>
          {preset.honesty}
        </Callout>
      )}
      <LiveHonestyNotes retrieval windowDrops tokenization />
      <Callout title="Local retrieval scorer" honesty>
        Scores are lexical cosine, with a character 3-gram fallback when a chunk shares no words with the query. No
        embeddings and no network lookup. Hits below the minimum score are not inserted.
      </Callout>
      <ForYourCode>
        Rank chunks, keep top-k above a score threshold, and insert them at a chosen point. Always show why a chunk
        won so students can see the shared terms.
      </ForYourCode>
    </section>
  )
}
