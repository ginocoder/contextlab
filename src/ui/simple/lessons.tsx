import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  FIXTURE_SEED,
  memoryPresets,
  orderingPresets,
  pipelinePresets,
  samplingPresets,
  windowPresets,
  type OrderingCard,
} from '../../fixtures'
import { pipelineInputFromPreset } from '../../fixtures/run'
import { simpleCardTitles, simpleHonesty, simpleLive, simplePolicies, simpleRoles } from '../../fixtures/simple'
import { assemble, reorderMessages } from '../../sim/assemble'
import { runPipeline } from '../../sim/pipeline'
import { mulberry32 } from '../../sim/prng'
import { retrieve } from '../../sim/retrieve'
import { sampleStep } from '../../sim/sample'
import { teachingDistribution } from '../../sim/teaching'
import { tokenize } from '../../sim/tokenize'
import { STOP_TOKEN_ID, type ChatMessage } from '../../sim/types'
import { fitWindow } from '../../sim/window'
import { useDebounced, wordCount } from '../bits'
import { findPreset } from '../sharedState'
import { ChanceBars, LessonBody, liveRequest, MessageList, Note, plural, SimpleLive, TokenPieces, WindowMeter, type LessonProps } from './parts'

export function TokenLesson({ tokenizer, inputs, update, examples, live }: LessonProps<'tokenization'>) {
  const tokens = useMemo(() => tokenize(inputs.text, tokenizer), [inputs.text, tokenizer])
  return (
    <LessonBody
      controls={
        <>
          {examples}
          <label class="simple-field">
            Your text
            <textarea value={inputs.text} onInput={(e) => update({ ...inputs, text: e.currentTarget.value })} />
          </label>
        </>
      }
    >
      <p class="simple-big">
        <strong>{plural(tokens.length, 'token')}</strong> for {plural(wordCount(inputs.text), 'word')}
      </p>
      <TokenPieces text={inputs.text} tokens={tokens} />
      <Note>{live ? simpleLive.tokens : simpleHonesty.tokens}</Note>
      {live && <SimpleLive chart={false} request={liveRequest([{ role: 'user', content: inputs.text }], { seed: FIXTURE_SEED })} />}
    </LessonBody>
  )
}

export function WindowLesson({ tokenizer, inputs, update, examples, live }: LessonProps<'windows'>) {
  const preset = findPreset(windowPresets, inputs.presetId)
  const fit = useMemo(
    () => fitWindow(preset.messages, tokenizer, { ...preset, policy: inputs.policy }),
    [preset, tokenizer, inputs.policy],
  )
  return (
    <LessonBody
      controls={
        <>
          {examples}
          <div class="presets" role="group" aria-label="What to remove first">
            <span class="simple-label">Remove first:</span>
            {simplePolicies.map((p) => (
              <button key={p.id} type="button" aria-pressed={inputs.policy === p.id} onClick={() => update({ ...inputs, policy: p.id })}>
                {p.label}
              </button>
            ))}
          </div>
        </>
      }
    >
      <WindowMeter fit={fit} />
      <p>{fit.drops.length ? `${plural(fit.drops.length, 'message')} removed to make it fit.` : 'Everything fits.'}</p>
      <MessageList messages={preset.messages} fit={fit} live={live} />
      <Note>{simpleHonesty.window}</Note>
      {live && <Note>{simpleLive.window}</Note>}
    </LessonBody>
  )
}

export function MemoryLesson({ tokenizer, inputs, update, examples, live }: LessonProps<'memory'>) {
  const preset = findPreset(memoryPresets, inputs.presetId)
  const count = inputs.memoryOff ? 0 : inputs.topK
  const { retrieval, messages, fit } = useMemo(() => {
    const retrieval = retrieve(preset.query, preset.store, count, inputs.minScore)
    const base: ChatMessage[] = [
      { id: 'sys', role: 'system', content: preset.system },
      ...preset.history,
      { id: 'user-latest', role: 'user', content: preset.query },
    ]
    const messages = assemble(base, retrieval.hits.map((h) => h.chunk), inputs.insert).messages
    return { retrieval, messages, fit: fitWindow(messages, tokenizer) }
  }, [preset, count, inputs.minScore, inputs.insert, tokenizer])
  const best = Math.max(...retrieval.ranked.map((h) => h.score), 0.0001)
  const chosen = new Set(retrieval.hits.map((h) => h.chunk.id))

  return (
    <LessonBody
      controls={
        <>
          {examples}
          <label class="simple-field">
            Notes to bring in: <strong>{count}</strong>
            <input
              type="range"
              min={0}
              max={preset.store.length}
              step={1}
              value={count}
              onInput={(e) => {
                const n = Number(e.currentTarget.value)
                update({ ...inputs, topK: n, memoryOff: n === 0 })
              }}
            />
          </label>
        </>
      }
    >
      <p class="simple-big">
        Question: <strong>{preset.query}</strong>
      </p>
      <h4>{live ? 'Best matches (local retrieval)' : 'Best matches'}</h4>
      <ul class="simple-matches">
        {retrieval.ranked.slice(0, Math.max(3, count)).map((h) => (
          <li key={h.chunk.id} class={chosen.has(h.chunk.id) ? 'picked' : undefined}>
            <div>
              <strong>{h.chunk.title ?? h.chunk.text}</strong> {chosen.has(h.chunk.id) && <span class="simple-tag">Brought in</span>}
            </div>
            <div class="scorebar" aria-hidden="true">
              <i style={{ width: `${(h.score / best) * 100}%` }} />
            </div>
            <span class="small">
              {h.score === 0
                ? 'No match'
                : h.method === 'lexical-cosine'
                  ? `Shared words: ${h.sharedTerms.slice(0, 5).join(', ')}`
                  : 'Only some letters in common'}
            </span>
          </li>
        ))}
      </ul>
      <h4>What the model receives</h4>
      <MessageList messages={messages} fit={fit} live={live} />
      {preset.honesty && <Note>{simpleHonesty.paraphrase}</Note>}
      <Note>{simpleHonesty.memory}</Note>
      {live && <Note>{simpleLive.memory}</Note>}
      {live && fit.drops.length > 0 && <Note>{simpleLive.window}</Note>}
    </LessonBody>
  )
}

const cardTitle = (c: OrderingCard) => simpleCardTitles[c.id] ?? c.title

export function OrderLesson({ inputs, update, live }: LessonProps<'ordering'>) {
  const preset = findPreset(orderingPresets, inputs.presetId)
  const cards = inputs.cards
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [announce, setAnnounce] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const refocus = useRef<string | null>(null)

  useEffect(() => {
    if (!refocus.current) return
    list.current?.querySelector<HTMLElement>(refocus.current)?.focus()
    refocus.current = null
  }, [cards])

  function move(from: number, to: number, focus?: string) {
    const card = cards[from]
    if (!card || from === to || to < 0 || to >= cards.length) return
    if (focus != null) refocus.current = `[data-simple-card="${card.id}"]${focus}`
    update({ ...inputs, cards: reorderMessages(cards, from, to) as OrderingCard[] })
    setAnnounce(`${cardTitle(card)} moved to position ${to + 1} of ${cards.length}.`)
  }

  function indexAt(x: number, y: number) {
    const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-simple-index]')
    return hit ? Number(hit.dataset.simpleIndex) : null
  }

  function endDrag() {
    setDragFrom(null)
    setOver(null)
  }

  return (
    <LessonBody
      controls={
        <>
          <ol class="cards simple-cards" ref={list}>
            {cards.map((card, i) => (
              <li
                key={card.id}
                class={`card${dragFrom === i ? ' dragging' : ''}${over === i && dragFrom !== i ? ' drop-target' : ''}`}
                tabIndex={0}
                data-simple-index={i}
                data-simple-card={card.id}
                aria-label={`${cardTitle(card)}, position ${i + 1} of ${cards.length}`}
                onPointerDown={(e) => {
                  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
                  setDragFrom(i)
                  setOver(i)
                  e.currentTarget.setPointerCapture(e.pointerId)
                }}
                onPointerMove={(e) => {
                  if (dragFrom == null) return
                  const hit = indexAt(e.clientX, e.clientY)
                  if (hit != null) setOver(hit)
                }}
                onPointerUp={() => {
                  if (dragFrom != null && over != null) move(dragFrom, over)
                  endDrag()
                }}
                onPointerCancel={endDrag}
                onKeyDown={(e) => {
                  const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
                  if (!delta) return
                  e.preventDefault()
                  move(i, i + delta, '')
                }}
              >
                <div class="row">
                  <strong>
                    {i + 1}. {cardTitle(card)}
                  </strong>
                  <span class="simple-move">
                    <button
                      type="button"
                      data-dir="up"
                      aria-label={`Move ${cardTitle(card)} up`}
                      aria-disabled={i === 0}
                      onClick={() => move(i, i - 1, ' [data-dir="up"]')}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      data-dir="down"
                      aria-label={`Move ${cardTitle(card)} down`}
                      aria-disabled={i === cards.length - 1}
                      onClick={() => move(i, i + 1, ' [data-dir="down"]')}
                    >
                      ↓
                    </button>
                  </span>
                </div>
                <div>{card.content}</div>
              </li>
            ))}
          </ol>
          <div class="row-controls">
            <button type="button" onClick={() => update({ ...inputs, cards: preset.cardsA })}>
              Reset order
            </button>
          </div>
          <p class="sr-only" role="status">
            {announce}
          </p>
        </>
      }
    >
      <h4>The prompt, read from start to finish</h4>
      <p class="simple-flow">{cards.map(cardTitle).join(' → ')}</p>
      {live ? (
        <>
          <Note>{simpleLive.attention}</Note>
          <SimpleLive request={liveRequest(cards, { seed: FIXTURE_SEED })} />
        </>
      ) : (
        <>
          <div class="simple-salience" role="img" aria-label="Classroom illustration of card position">
            {cards.map((c, i) => (
              <span key={c.id} style={{ background: `rgba(15, 118, 110, ${0.2 + ((i + 1) / cards.length) * 0.6})` }} />
            ))}
          </div>
          <Note>{simpleHonesty.salience}</Note>
        </>
      )}
    </LessonBody>
  )
}

export function SampleLesson({ tokenizer, inputs, update, live }: LessonProps<'sampling'>) {
  const preset = findPreset(samplingPresets, inputs.presetId)
  const { params, seed } = inputs
  const sim = useMemo(() => {
    if (live) return null
    const dist = (generated: string) =>
      teachingDistribution({ tokenizer, context: preset.prompt, generated, script: preset.script }).candidates
    const bars = sampleStep(dist(''), params, () => 0, 0).afterTopP.slice(0, 6)
    const rng = mulberry32(seed)
    let reply = ''
    for (let i = 0; i < 16; i++) {
      const step = sampleStep(dist(reply), params, rng, i)
      if (step.chosen.id === STOP_TOKEN_ID) break
      reply += tokenizer.decode([step.chosen.id])
    }
    return { bars, reply }
  }, [live, tokenizer, preset, params, seed])

  return (
    <LessonBody
      controls={
        <>
          <label class="simple-field">
            Temperature: <strong>{params.temperature.toFixed(1)}</strong>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={params.temperature}
              onInput={(e) => update({ ...inputs, params: { ...params, temperature: Number(e.currentTarget.value) } })}
            />
            <span class="simple-scale">
              <span>Steady</span>
              <span>Adventurous</span>
            </span>
          </label>
          <div class="row-controls">
            <button type="button" onClick={() => update({ ...inputs, seed: (seed + 1) >>> 0 || 1 })}>
              Try another roll
            </button>
            <span class="small">Roll number (seed): {seed}</span>
          </div>
          {live && (
            <div>
              <label class="simple-field">
                Top-k
                <input type="number" value={params.topK ?? 8} disabled aria-describedby="simple-topk-why" />
              </label>
              <p class="small" id="simple-topk-why">
                {simpleLive.topK}
              </p>
            </div>
          )}
        </>
      }
    >
      <p class="simple-big">
        Question: <strong>{preset.prompt}</strong>
      </p>
      {sim ? (
        <>
          <h4>Chances for the first token</h4>
          <ChanceBars bars={sim.bars} />
          <h4>Simulated reply</h4>
          <p class="simple-reply">
            <strong>{sim.reply.trim() || '(stopped right away)'}</strong>
          </p>
          <Note>{simpleHonesty.sampling} The same roll number always repeats the same reply.</Note>
        </>
      ) : (
        <SimpleLive
          request={liveRequest([{ role: 'user', content: preset.prompt }], {
            temperature: params.temperature,
            topP: params.topP ?? 1,
            seed,
          })}
        />
      )}
    </LessonBody>
  )
}

export function PipelineLesson({ tokenizer, inputs, update, examples, live }: LessonProps<'pipeline'>) {
  const preset = findPreset(pipelinePresets, inputs.presetId)
  const text = useDebounced(inputs.text, 150)
  const result = useMemo(
    () =>
      runPipeline(
        { ...pipelineInputFromPreset(preset), userText: text, insert: inputs.insert, ...(live ? { maxNewTokens: 0 } : {}) },
        tokenizer,
      ),
    [preset, text, inputs.insert, live, tokenizer],
  )
  const hits = result.retrieval?.hits ?? []
  const fixed = Boolean(preset.orderedMessages)

  return (
    <LessonBody
      controls={
        <>
          {examples}
          <label class="simple-field">
            Your question
            <textarea value={inputs.text} readOnly={fixed} onInput={(e) => update({ ...inputs, text: e.currentTarget.value })} />
          </label>
          {fixed && <p class="small">{simpleHonesty.fixedQuestion}</p>}
        </>
      }
    >
      <ol class="simple-stages">
        <li>
          <h4>Tokens{live ? ' (local estimate)' : ''}</h4>
          <p>{plural(result.tokens.length, 'token')} in your question.</p>
          <TokenPieces text={result.userText} tokens={result.tokens} />
          {live && <Note>{simpleLive.tokens}</Note>}
        </li>
        <li>
          <h4>Memory{live ? ' (local retrieval)' : ''}</h4>
          <p>{hits.length ? `Brought in: ${hits.map((h) => h.chunk.title ?? h.chunk.text).join(', ')}.` : 'No notes brought in.'}</p>
          {live && <Note>{simpleLive.memory}</Note>}
        </li>
        <li>
          <h4>Context window{live ? ' (app side)' : ''}</h4>
          <WindowMeter fit={result.window} />
          <p>{result.window.drops.length ? `${plural(result.window.drops.length, 'message')} removed.` : 'Everything fits.'}</p>
          {live && <Note>{simpleLive.window}</Note>}
        </li>
        <li>
          <h4>Prompt order</h4>
          <p class="simple-flow">{result.assembled.messages.map((m) => simpleRoles[m.role]).join(' → ') || 'Nothing left to send.'}</p>
          {live && <Note>{simpleLive.attention}</Note>}
        </li>
        <li>
          <h4>Reply</h4>
          {live ? (
            <>
              <p class="small">{simpleLive.topK}</p>
              <SimpleLive
                request={liveRequest(result.assembled.messages, {
                  temperature: preset.sample.temperature,
                  topP: preset.sample.topP ?? 1,
                  seed: result.seed,
                  maxTokens: preset.replyReserve,
                })}
              />
            </>
          ) : (
            <>
              {result.bars[0] && <ChanceBars bars={result.bars[0].slice(0, 4)} />}
              <p class="simple-reply">
                <strong>{result.outputText.trim() || '(no reply)'}</strong>
              </p>
              <Note>
                {simpleHonesty.sampling} {simpleHonesty.pipeline}
              </Note>
            </>
          )}
        </li>
      </ol>
    </LessonBody>
  )
}
