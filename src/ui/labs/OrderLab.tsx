import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { orderingPresets, type OrderingCard } from '../../fixtures'
import { rankDisplayBars } from '../../sim/sample'
import { teachingDistribution } from '../../sim/teaching'
import { tokenize } from '../../sim/tokenize'
import type { Tokenizer } from '../../sim/types'
import { Callout, ForYourCode, PresetBar, ProbBars } from '../bits'
import { LiveHonestyNotes, LiveLogprobCharts, LiveOutput, useLiveCall } from '../LiveBits'
import { toProviderMessages } from '../liveClient'
import { useLiveSession } from '../liveSession'
import { useLabReport, type LabSync } from '../sharedState'

function cardsToText(cards: OrderingCard[]): string {
  return cards.map((c) => `[${c.role}]\n${c.content}`).join('\n\n')
}

function salience(cards: OrderingCard[]): number[] {
  const n = cards.length
  return cards.map((_, i) => (i + 1) / n)
}

function cardIndexFromPoint(clientX: number, clientY: number): number | null {
  const hit = document.elementFromPoint(clientX, clientY)?.closest('[data-card-index]')
  if (!(hit instanceof HTMLElement)) return null
  const index = Number(hit.dataset.cardIndex)
  return Number.isInteger(index) ? index : null
}

export function OrderLab({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'ordering'>
}) {
  const live = useLiveSession()
  const liveCall = useLiveCall()
  const start = orderingPresets.find((p) => p.id === (sync?.initial?.presetId ?? initialPreset)) ?? orderingPresets[0]!
  const [presetId, setPresetId] = useState(start.id)
  const preset = orderingPresets.find((p) => p.id === presetId) ?? orderingPresets[0]!
  const [cards, setCards] = useState<OrderingCard[]>(sync?.initial?.cards ?? start.cardsA)
  useLabReport(sync, { presetId, cards })
  const [focus, setFocus] = useState(0)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<number | null>(null)
  const dragFromRef = useRef<number | null>(null)
  const dropTargetRef = useRef<number | null>(null)

  const flat = cardsToText(cards)
  const tokens = useMemo(() => tokenize(flat, tokenizer), [flat, tokenizer])
  useEffect(() => {
    onBudget(tokens.length, 48)
  }, [tokens.length, onBudget])
  const clearLive = liveCall.clear
  useEffect(() => {
    clearLive()
  }, [presetId, flat, clearLive])

  const distA = teachingDistribution({
    tokenizer,
    context: cardsToText(preset.cardsA),
    generated: '',
    script: { text: 'Request leave in the handbook portal.', distractors: [' later', ' maybe'] },
  })
  const distB = teachingDistribution({
    tokenizer,
    context: cardsToText(cards),
    generated: '',
    script: { text: 'Request leave in the handbook portal.', distractors: [' later', ' maybe'] },
  })
  const barsA = rankDisplayBars(distA.candidates, 10)
  const barsB = rankDisplayBars(distB.candidates, 10)

  function reorder(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= cards.length || to >= cards.length) return
    const next = cards.slice()
    const [item] = next.splice(from, 1)
    if (!item) return
    next.splice(to, 0, item)
    setCards(next)
    setFocus(to)
  }

  function move(index: number, delta: number) {
    reorder(index, index + delta)
  }

  function clearDrag() {
    dragFromRef.current = null
    dropTargetRef.current = null
    setDragFrom(null)
    setDropTarget(null)
  }

  function finishPointerDrag() {
    const from = dragFromRef.current
    const to = dropTargetRef.current
    clearDrag()
    if (from != null && to != null) reorder(from, to)
  }

  const weights = salience(cards)

  return (
    <section>
      <h2>Prompt Ordering</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar
        presets={orderingPresets}
        active={preset.id}
        onPick={(id) => {
          const next = orderingPresets.find((p) => p.id === id)!
          setPresetId(id)
          setCards(next.cardsA)
        }}
      />
      <div class="row-controls">
        <button type="button" onClick={() => setCards(preset.cardsA)}>
          Order A
        </button>
        <button type="button" onClick={() => setCards(preset.cardsB)}>
          Order B
        </button>
      </div>
      <div class="cards">
        {cards.map((card, i) => (
          <article
            key={card.id}
            class={`card${dragFrom === i ? ' dragging' : ''}${dropTarget === i && dragFrom !== i ? ' drop-target' : ''}`}
            tabIndex={0}
            data-card-index={i}
            data-card-id={card.id}
            onFocus={() => setFocus(i)}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              if ((e.target as HTMLElement).closest('button')) return
              dragFromRef.current = i
              dropTargetRef.current = i
              setDragFrom(i)
              setDropTarget(i)
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (dragFromRef.current == null) return
              const hit = cardIndexFromPoint(e.clientX, e.clientY)
              if (hit == null) return
              dropTargetRef.current = hit
              setDropTarget(hit)
            }}
            onPointerUp={finishPointerDrag}
            onPointerCancel={clearDrag}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                move(i, -1)
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                move(i, 1)
              }
            }}
          >
            <div class="row">
              <strong>
                {card.title} · {card.role}
              </strong>
              <span>
                <button type="button" onClick={() => move(i, -1)} aria-label={`Move ${card.title} up`}>
                  Move up
                </button>{' '}
                <button type="button" onClick={() => move(i, 1)} aria-label={`Move ${card.title} down`}>
                  Move down
                </button>
              </span>
            </div>
            <div>{card.content}</div>
          </article>
        ))}
      </div>
      <p class="small">
        Drag a card onto another card to reorder. Focused card index {focus + 1}. Arrow up / arrow down also reorders.
      </p>
      {live.mode === 'simulation' && (
        <div class="panel">
          <h3>Salience strip — classroom illustration</h3>
          <p class="small">
            Later cards are drawn stronger so order is visible. This is a classroom illustration, not attention weights.
          </p>
          <div class="salience" aria-label="Classroom salience illustration">
            {weights.map((w, i) => (
              <i key={cards[i]!.id} style={{ flex: 1, opacity: 0.25 + w * 0.75 }} title={cards[i]!.title} />
            ))}
          </div>
        </div>
      )}
      {live.mode !== 'simulation' && (
        <div class="panel">
          <h3>Attention</h3>
          <p>Attention was not returned. The salience strip is hidden in Live mode.</p>
        </div>
      )}
      <div class="panel">
        <h3>Flat tokens · {tokens.length}{live.mode !== 'simulation' ? ' · local cl100k_base' : ''}</h3>
        <p class="source">{flat}</p>
      </div>
      {live.mode === 'simulation' && (
        <div class="split">
          <div class="panel">
            <h3>Order A teaching bars</h3>
            <ProbBars bars={barsA} />
          </div>
          <div class="panel">
            <h3>Current order teaching bars</h3>
            <ProbBars bars={barsB} />
          </div>
        </div>
      )}
      {live.mode === 'compare' && (
        <div class="split">
          <div class="panel">
            <h3>Simulation</h3>
            <p class="small">Order A teaching bars</p>
            <ProbBars bars={barsA} />
            <p class="small">Current order teaching bars</p>
            <ProbBars bars={barsB} />
          </div>
          <div class="panel">
            <h3>Live API</h3>
            <button
              type="button"
              class="primary"
              disabled={liveCall.pending}
              onClick={() =>
                liveCall.run({
                  messages: toProviderMessages(cards.map((c) => ({ role: c.role, content: c.content }))),
                  temperature: 0.7,
                  top_p: 0.9,
                  max_tokens: 32,
                  logprobs: true,
                })
              }
            >
              Run Live
            </button>
            <LiveOutput result={liveCall.result} error={liveCall.error} pending={liveCall.pending} />
            <LiveLogprobCharts result={liveCall.result} />
          </div>
        </div>
      )}
      {live.mode === 'live' && (
        <div class="panel">
          <h3>Live API</h3>
          <p class="small">Provider seed repeatability is not guaranteed.</p>
          <button
            type="button"
            class="primary"
            disabled={liveCall.pending}
            onClick={() =>
              liveCall.run({
                messages: toProviderMessages(cards.map((c) => ({ role: c.role, content: c.content }))),
                temperature: 0.7,
                top_p: 0.9,
                max_tokens: 32,
                logprobs: true,
              })
            }
          >
            Run Live
          </button>
          <LiveOutput result={liveCall.result} error={liveCall.error} pending={liveCall.pending} />
          <LiveLogprobCharts result={liveCall.result} />
        </div>
      )}
      {live.mode === 'simulation' && (
        <Callout title="Salience illustration" honesty>
          The strip is a classroom illustration of position. It is never a readout of attention weights.
        </Callout>
      )}
      <LiveHonestyNotes attention tokenization />
      <ForYourCode>
        Serialize messages in the order you intend. Put rules where the model will actually see them, and compare two
        orders with the same cards.
      </ForYourCode>
    </section>
  )
}
