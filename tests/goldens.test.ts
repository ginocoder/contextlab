import { describe, expect, it, beforeAll } from 'vitest'
import { tokenize } from '../src/sim/tokenize'
import { densityCells, fitWindow } from '../src/sim/window'
import { retrieve } from '../src/sim/retrieve'
import { assemble } from '../src/sim/assemble'
import { mulberry32 } from '../src/sim/prng'
import { distributionFromLogits, greedyPick, rankDisplayBars, sampleStep, softmax } from '../src/sim/sample'
import { teachingDistribution } from '../src/sim/teaching'
import {
  FIXTURE_VERSION,
  memoryPresets,
  orderingPresets,
  pipelinePresets,
  samplingPresets,
  tokenizationPresets,
  windowPresets,
} from '../src/fixtures'
import { getTokenizer } from './helpers'
import type { Tokenizer } from '../src/sim/types'
import {
  HANDBOOK_TOP_CHUNK,
  K_EVICT_DROP_IDS,
  PARAPHRASE_LEAVE_SCORE,
  TOKEN_HELLO_IDS,
  TOKEN_HELLO_SPANS,
  TOKEN_PRESET_IDS,
  WINDOW_COMPARE_MEMORY_FIRST_DROP_IDS,
  WINDOW_FROM_START_DROP_IDS,
  WINDOW_OVERFLOW_DROP_IDS,
  WINDOW_RESERVE_STARVE_DROP_IDS,
  WINDOW_SYSTEM_LARGE_DROP_IDS,
} from './frozen-goldens'

let tok: Tokenizer

beforeAll(async () => {
  tok = await getTokenizer()
})

describe('fixture version', () => {
  it('is sim-fixtures@1', () => {
    expect(FIXTURE_VERSION).toBe('sim-fixtures@1')
  })
})

describe('tokenize goldens', () => {
  it('records id, text, start, end for the short-sentence preset', () => {
    const text = tokenizationPresets[0]!.text
    const tokens = tokenize(text, tok)
    expect(tokens.length).toBeGreaterThan(0)
    expect(tokens.map((t) => t.id)).toEqual(TOKEN_HELLO_IDS)
    expect(tokens).toEqual(TOKEN_HELLO_SPANS)
    expect(tokens.map((t) => t.id)).toEqual(tok.encode(text))
    let rebuilt = ''
    for (const t of tokens) {
      expect(t.start).toBeGreaterThanOrEqual(0)
      expect(t.end).toBeGreaterThanOrEqual(t.start)
      expect(t.end).toBeLessThanOrEqual(text.length)
      rebuilt += t.text.startsWith('\\x') ? '' : t.text
    }
    expect(tok.decode(tokens.map((t) => t.id))).toBe(text)
    expect(tokens[0]).toMatchObject({ start: 0 })
    expect(tokens[tokens.length - 1]!.end).toBe(text.length)
  })

  it('covers every tokenization preset with stable spans', () => {
    for (const preset of tokenizationPresets) {
      const tokens = tokenize(preset.text, tok)
      expect(tokens.map((t) => t.id)).toEqual(TOKEN_PRESET_IDS[preset.id])
      expect(tokens.map((t) => t.id)).toEqual(tok.encode(preset.text))
      expect(tok.decode(tokens.map((t) => t.id))).toBe(preset.text)
      if (preset.compareText) {
        const other = tokenize(preset.compareText, tok)
        expect(other.length).not.toBe(tokens.length)
      }
    }
  })

  it('includes camelCase, URL, non-English, and padded-space presets', () => {
    expect(tokenizationPresets.map((p) => p.id)).toEqual(
      expect.arrayContaining(['tok-camel', 'tok-url', 'tok-spanish', 'tok-spaces']),
    )
    const padded = tokenizationPresets.find((p) => p.id === 'tok-spaces')!
    expect(padded.text.startsWith(' ')).toBe(true)
    expect(padded.text.endsWith(' ')).toBe(true)
  })

  it('splits the emoji preset across more than one token', () => {
    const preset = tokenizationPresets.find((p) => p.id === 'tok-emoji')!
    const tokens = tokenize(preset.text, tok)
    const coveringGlobe = tokens.filter((t) => t.start < preset.text.indexOf('🌍') + 2 && t.end > preset.text.indexOf('🌍'))
    expect(coveringGlobe.length).toBeGreaterThan(1)
  })
})

describe('fitWindow goldens', () => {
  it('keeps a short transcript and logs no drops', () => {
    const preset = windowPresets.find((p) => p.id === 'win-fit')!
    const fit = fitWindow(preset.messages, tok, preset)
    expect(fit.drops).toEqual([])
    expect(fit.used).toBeLessThanOrEqual(fit.budget)
    expect(fit.budget).toBe(preset.windowSize - preset.replyReserve)
  })

  it('drops oldest history first and records each drop', () => {
    const preset = windowPresets.find((p) => p.id === 'win-overflow')!
    const fit = fitWindow(preset.messages, tok, preset)
    expect(fit.drops.length).toBeGreaterThan(0)
    expect(fit.drops[0]!.reason).toBe('drop-oldest-history')
    expect(fit.drops.map((d) => d.messageId)).toEqual(WINDOW_OVERFLOW_DROP_IDS)
    expect(fit.drops[0]!.messageId).toBe('u1')
    const keptIds = fit.kept.map((m) => m.id)
    expect(keptIds).toContain('sys')
    expect(keptIds).toContain('u3')
    expect(fit.used).toBeLessThanOrEqual(fit.budget)
    for (const drop of fit.drops) {
      expect(drop.tokenCount).toBeGreaterThan(0)
      expect(drop.preview.length).toBeGreaterThan(0)
    }
    for (const dropped of fit.dropped) {
      const drop = fit.drops.find((d) => d.messageId === dropped.id)!
      expect(dropped.tokens.length).toBe(drop.tokenCount)
      expect(dropped.tokens.map((t) => t.id)).toEqual(tokenize(dropped.content, tok).map((t) => t.id))
      expect(dropped.tokens.every((t) => t.end >= t.start)).toBe(true)
    }
  })

  it('honors drop-from-start naive truncation', () => {
    const preset = windowPresets.find((p) => p.id === 'win-overflow')!
    const fit = fitWindow(preset.messages, tok, { ...preset, policy: 'drop-from-start' })
    expect(fit.drops.map((d) => d.messageId)).toEqual(WINDOW_FROM_START_DROP_IDS)
    expect(fit.drops[0]!.reason).toBe('drop-from-start')
    expect(fit.kept.some((m) => m.id === 'sys')).toBe(false)
  })

  it('drops a system prompt that is larger than the budget', () => {
    const preset = windowPresets.find((p) => p.id === 'win-system-large')!
    expect(tok.encode(preset.messages[0]!.content).length).toBeGreaterThan(preset.windowSize - preset.replyReserve)
    const fit = fitWindow(preset.messages, tok, preset)
    expect(fit.drops.map((d) => d.messageId)).toEqual(WINDOW_SYSTEM_LARGE_DROP_IDS)
    expect(fit.kept.some((m) => m.id === 'u1')).toBe(true)
  })

  it('shows reply reserve starving the prompt', () => {
    const preset = windowPresets.find((p) => p.id === 'win-reserve-starve')!
    expect(preset.replyReserve).toBe(56)
    expect(preset.windowSize - preset.replyReserve).toBe(8)
    const fit = fitWindow(preset.messages, tok, preset)
    expect(fit.drops.map((d) => d.messageId)).toEqual(WINDOW_RESERVE_STARVE_DROP_IDS)
    expect(fit.used).toBeLessThanOrEqual(8)
  })

  it('compares the three policies on the same overflow', () => {
    const preset = windowPresets.find((p) => p.id === 'win-policy-compare')!
    const oldest = fitWindow(preset.messages, tok, { ...preset, policy: 'drop-oldest-history' })
    const naive = fitWindow(preset.messages, tok, { ...preset, policy: 'drop-from-start' })
    const memoryFirst = fitWindow(preset.messages, tok, { ...preset, policy: 'drop-memory-first' })
    expect(oldest.drops.map((d) => d.messageId)).toEqual(WINDOW_OVERFLOW_DROP_IDS)
    expect(naive.drops.map((d) => d.messageId)).toEqual(['sys', 'mem-leave', 'u1'])
    expect(memoryFirst.drops.map((d) => d.messageId)).toEqual(WINDOW_COMPARE_MEMORY_FIRST_DROP_IDS)
    expect(memoryFirst.drops[0]!.reason).toBe('drop-memory-first')
  })

  it('keeps the density preset above 256 tokens', () => {
    const preset = windowPresets.find((p) => p.id === 'win-density')!
    const total = preset.messages.reduce((n, m) => n + tok.encode(m.content).length, 0)
    expect(total).toBeGreaterThan(256)
  })

  it('builds density cells from real engine transcript slices', () => {
    const preset = windowPresets.find((p) => p.id === 'win-density')!
    const density = densityCells(preset.messages, tok, 16)
    const encoded = preset.messages.reduce((n, m) => n + tokenize(m.content, tok).length, 0)
    expect(density.totalTokens).toBe(encoded)
    expect(density.totalTokens).toBeGreaterThan(256)
    expect(density.cells.reduce((n, cell) => n + cell.tokenCount, 0)).toBe(density.totalTokens)
    expect(density.cells.length).toBe(Math.ceil(density.totalTokens / 16))
    for (const cell of density.cells.slice(0, -1)) {
      expect(cell.tokenCount).toBe(16)
    }
    const last = density.cells[density.cells.length - 1]!
    expect(last.tokenCount).toBeGreaterThan(0)
    expect(last.tokenCount).toBeLessThanOrEqual(16)
    expect(density.cells[0]!.roles.system).toBeGreaterThan(0)
    expect(density.cells.some((cell) => cell.roles.user > 0)).toBe(true)
    expect(density.cells.some((cell) => cell.dominantRole === 'system')).toBe(true)
    expect(density.cells.some((cell) => cell.dominantRole === 'user')).toBe(true)
  })
})

describe('ordering display bars', () => {
  it('ranks ordering bars with the engine softmax helper', () => {
    const preset = orderingPresets.find((p) => p.id === 'ord-rules-first')!
    const context = preset.cardsA.map((c) => `[${c.role}]\n${c.content}`).join('\n\n')
    const dist = teachingDistribution({
      tokenizer: tok,
      context,
      generated: '',
      script: { text: 'Request leave in the handbook portal.', distractors: [' later', ' maybe'] },
    })
    const bars = rankDisplayBars(dist.candidates, 10)
    const engine = distributionFromLogits(dist.candidates, 1).slice(0, 10)
    expect(bars).toEqual(engine)
    const probs = softmax(
      dist.candidates.map((c) => c.logit),
      1,
    )
    const expected = dist.candidates
      .map((c, i) => ({ id: c.id, text: c.text, probability: probs[i]! }))
      .sort((a, b) => b.probability - a.probability || a.id - b.id)
      .slice(0, 10)
    expect(bars).toEqual(expected)
    expect(bars.length).toBe(Math.min(10, dist.candidates.length))
    expect(bars.length).toBeGreaterThan(1)
    expect(bars[0]!.probability).toBeGreaterThanOrEqual(bars[1]!.probability)
  })
})

describe('retrieve goldens', () => {
  it('ranks by score desc, then chunk id asc, and explains shared terms', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-handbook')!
    const result = retrieve(preset.query, preset.store, preset.topK)
    expect(result.hits[0]!.chunk.id).toBe(HANDBOOK_TOP_CHUNK)
    expect(result.hits[0]!.method).toBe('lexical-cosine')
    expect(result.hits[0]!.sharedTerms.length).toBeGreaterThan(0)
    expect(result.hits[0]!.explanation).toMatch(/Shared terms/)
    for (let i = 1; i < result.ranked.length; i++) {
      const prev = result.ranked[i - 1]!
      const cur = result.ranked[i]!
      expect(prev.score > cur.score || (prev.score === cur.score && prev.chunk.id <= cur.chunk.id)).toBe(true)
    }
  })

  it('uses character 3-gram fallback when no words are shared', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-fallback')!
    const result = retrieve(preset.query, preset.store, preset.topK)
    expect(result.ranked.every((h) => h.method === 'char-3gram-cosine')).toBe(true)
    expect(result.hits[0]!.explanation).toMatch(/3-gram/)
    expect(result.hits).toHaveLength(2)
    expect(result.hits[0]!.score).toBeGreaterThanOrEqual(result.hits[1]!.score)
  })

  it('treats the paraphrase preset as a lexical miss for the leave chunk', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-paraphrase')!
    const result = retrieve(preset.query, preset.store, preset.topK, preset.minScore)
    const leave = result.ranked.find((h) => h.chunk.id === 'hb-leave')!
    expect(leave.method).toBe('char-3gram-cosine')
    expect(leave.score).toBe(PARAPHRASE_LEAVE_SCORE)
    expect(preset.honesty).toMatch(/Lexical miss/)
  })

  it('filters hits below the minimum score threshold', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-handbook')!
    const result = retrieve(preset.query, preset.store, preset.topK, 0.5)
    expect(result.hits.map((h) => h.chunk.id)).toEqual(['hb-leave'])
    expect(result.hits.every((h) => h.score >= 0.5)).toBe(true)
  })

  it('lets a too-large k evict window messages after insertion', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-k-evict')!
    const result = retrieve(preset.query, preset.store, preset.topK, preset.minScore)
    expect(result.hits).toHaveLength(6)
    const assembled = assemble(
      [
        { id: 'sys', role: 'system', content: preset.system },
        ...preset.history,
        { id: 'user-latest', role: 'user', content: preset.query },
      ],
      result.hits.map((h) => h.chunk),
      preset.insert,
    )
    const fit = fitWindow(assembled.messages, tok)
    expect(fit.drops.map((d) => d.messageId)).toEqual(K_EVICT_DROP_IDS)
  })

  it('defines a memory-off preset', () => {
    const preset = memoryPresets.find((p) => p.id === 'mem-off')!
    expect(preset.memoryOff).toBe(true)
  })
})

describe('assemble goldens', () => {
  it('inserts retrieved chunks before the latest user turn by default', () => {
    const assembled = assemble(
      [
        { id: 'sys', role: 'system', content: 'Rules' },
        { id: 'u1', role: 'user', content: 'Question' },
      ],
      [{ id: 'hb-leave', text: 'Leave policy' }],
      'before-user',
    )
    expect(assembled.messages.map((m) => m.id)).toEqual(['sys', 'memory:hb-leave', 'u1'])
  })
})

describe('sampling goldens', () => {
  it('uses mulberry32 deterministically from seed 42', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('softmax is a probability distribution', () => {
    const p = softmax([1, 2, 3], 1)
    expect(p.reduce((n, x) => n + x, 0)).toBeCloseTo(1, 10)
    expect(p[2]!).toBeGreaterThan(p[1]!)
  })

  it('temperature 0 is greedy and breaks ties toward the lowest token id', () => {
    const winner = greedyPick([
      { id: 9, text: 'b', logit: 3 },
      { id: 2, text: 'a', logit: 3 },
      { id: 4, text: 'c', logit: 1 },
    ])
    expect(winner.id).toBe(2)
    const step = sampleStep(
      [
        { id: 9, text: 'b', logit: 3 },
        { id: 2, text: 'a', logit: 3 },
      ],
      { temperature: 0, topK: 8, topP: 1 },
      mulberry32(42),
      0,
    )
    expect(step.greedy).toBe(true)
    expect(step.chosen.id).toBe(2)
  })

  it('applies top-k, top-p, and renormalizes', () => {
    const candidates = [
      { id: 1, text: 'a', logit: 3 },
      { id: 2, text: 'b', logit: 2 },
      { id: 3, text: 'c', logit: 1 },
      { id: 4, text: 'd', logit: 0 },
    ]
    const step = sampleStep(candidates, { temperature: 1, topK: 2, topP: 0.9 }, mulberry32(42), 0)
    const liveK = step.afterTopK.filter((x) => x.probability > 0)
    expect(liveK.length).toBeLessThanOrEqual(2)
    const sumK = step.afterTopK.reduce((n, x) => n + x.probability, 0)
    expect(sumK).toBeCloseTo(1, 10)
    const sumP = step.afterTopP.reduce((n, x) => n + x.probability, 0)
    expect(sumP).toBeCloseTo(1, 10)
  })

  it('defines warm-and-new-seed, top-k, and top-p presets', () => {
    expect(samplingPresets.map((p) => p.id)).toEqual(
      expect.arrayContaining(['smp-warm-seed', 'smp-topk', 'smp-topp']),
    )
    expect(samplingPresets.find((p) => p.id === 'smp-warm-seed')!.seed).toBe(99)
    expect(samplingPresets.find((p) => p.id === 'smp-topk')!.sample.topK).toBe(2)
    expect(samplingPresets.find((p) => p.id === 'smp-topp')!.sample.topP).toBe(0.35)
  })

  it('top-k 2 and top-p 0.35 shrink the live bar set', () => {
    const candidates = [
      { id: 1, text: 'a', logit: 4 },
      { id: 2, text: 'b', logit: 3 },
      { id: 3, text: 'c', logit: 2 },
      { id: 4, text: 'd', logit: 1 },
      { id: 5, text: 'e', logit: 0 },
    ]
    const topk = sampleStep(candidates, { temperature: 1, topK: 2, topP: 1 }, mulberry32(42), 0)
    expect(topk.afterTopK.filter((x) => x.probability > 0)).toHaveLength(2)
    const topp = sampleStep(candidates, { temperature: 1, topK: 12, topP: 0.35 }, mulberry32(42), 0)
    expect(topp.afterTopP.filter((x) => x.probability > 0).length).toBeLessThan(
      topp.afterTemperature.filter((x) => x.probability > 0).length,
    )
  })

  it('builds a teaching distribution for a sampling preset', () => {
    const preset = samplingPresets[0]!
    const dist = teachingDistribution({
      tokenizer: tok,
      context: preset.prompt,
      generated: '',
      script: preset.script,
    })
    expect(dist.source).toBe('scripted-reply')
    expect(dist.candidates.length).toBeGreaterThan(3)
    expect(dist.honesty).toMatch(/Teaching probabilities/)
  })
})

describe('pipeline preset coverage', () => {
  it('defines the five approved pipeline presets', () => {
    expect(pipelinePresets.map((p) => p.name)).toEqual([
      'Short ask',
      'Too much history',
      'Forgot the handbook',
      'Rules last',
      'Hot sampler',
    ])
  })
})
