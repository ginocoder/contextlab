import type { Candidate, TeachingDistribution, Tokenizer } from './types'
import { STOP_TOKEN_ID, STOP_TOKEN_TEXT } from './types'

const FALLBACK_PIECES = [
  ' The',
  ' a',
  ' to',
  ' of',
  ' and',
  ' is',
  ' in',
  ' for',
  ' this',
  ' that',
  ' answer',
  ' context',
  '.',
  ',',
  ' I',
  ' we',
]

export interface ScriptedReply {
  text: string
  distractors: string[]
}

function hash32(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pieceId(tokenizer: Tokenizer, piece: string): number | null {
  if (piece === STOP_TOKEN_TEXT) return STOP_TOKEN_ID
  const ids = tokenizer.encode(piece)
  if (ids.length === 1) return ids[0]!
  return ids[0] ?? null
}

function uniqueCandidates(
  tokenizer: Tokenizer,
  entries: { text: string; logit: number }[],
): Candidate[] {
  const byId = new Map<number, Candidate>()
  for (const e of entries) {
    const id = e.text === STOP_TOKEN_TEXT ? STOP_TOKEN_ID : pieceId(tokenizer, e.text)
    if (id == null) continue
    const prev = byId.get(id)
    if (!prev || e.logit > prev.logit) {
      byId.set(id, { id, text: e.text === STOP_TOKEN_TEXT ? STOP_TOKEN_TEXT : tokenizer.decode([id]), logit: e.logit })
    }
  }
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

export function scriptedTokens(text: string, tokenizer: Tokenizer): { id: number; text: string }[] {
  return tokenizer.encode(text).map((id) => ({ id, text: tokenizer.decode([id]) }))
}

export function teachingDistribution(options: {
  tokenizer: Tokenizer
  context: string
  generated: string
  script?: ScriptedReply | null
}): TeachingDistribution {
  const { tokenizer, context, generated, script } = options
  const honesty =
    'Teaching probabilities from a classroom next-token table. These are not measurements from a live model.'

  if (script) {
    const target = scriptedTokens(script.text, tokenizer)
    const produced = tokenizer.encode(generated)
    const nextIndex = produced.length
    const remaining = target.slice(nextIndex)
    const entries: { text: string; logit: number }[] = []
    if (remaining.length === 0) {
      entries.push({ text: STOP_TOKEN_TEXT, logit: 6 })
      for (const d of script.distractors.slice(0, 8)) entries.push({ text: d, logit: 0.4 })
    } else {
      const next = remaining[0]!
      entries.push({ text: next.text, logit: 4.6 })
      if (remaining[1]) entries.push({ text: remaining[1].text, logit: 1.4 })
      for (const [i, d] of script.distractors.entries()) {
        entries.push({ text: d, logit: 1.1 - i * 0.12 })
      }
      entries.push({ text: STOP_TOKEN_TEXT, logit: nextIndex === 0 ? -1 : 0.2 })
    }
    return {
      source: 'scripted-reply',
      contextPreview: context.slice(-180),
      candidates: uniqueCandidates(tokenizer, entries),
      honesty,
    }
  }

  const h = hash32(`${context}\n${generated}`)
  const entries: { text: string; logit: number }[] = []
  for (let i = 0; i < FALLBACK_PIECES.length; i++) {
    const piece = FALLBACK_PIECES[i]!
    const bump = ((h >>> (i % 16)) & 7) / 4
    entries.push({ text: piece, logit: 1.2 + bump - i * 0.04 })
  }
  entries.push({ text: STOP_TOKEN_TEXT, logit: generated.length > 24 ? 2.4 : 0.1 })
  return {
    source: 'open-ended-simulation-fallback',
    contextPreview: context.slice(-180),
    candidates: uniqueCandidates(tokenizer, entries),
    honesty:
      'Open-ended simulation fallback: hashed teaching logits, not a model forward pass. ' + honesty,
  }
}
