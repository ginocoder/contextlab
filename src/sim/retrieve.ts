import type { MemoryChunk, RetrievalHit, RetrievalResult } from './types'
import { DEFAULT_TOP_K_RETRIEVE } from './types'

const WORD = /[a-z0-9]+/g
const STOP = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'to',
  'of',
  'in',
  'on',
  'do',
  'i',
  'how',
  'what',
  'when',
  'according',
  'and',
  'or',
  'for',
])

export function wordTerms(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w))
}

export function charTrigrams(text: string): string[] {
  const s = text.toLowerCase().replace(/\s+/g, ' ').trim()
  if (s.length === 0) return []
  if (s.length < 3) return [s]
  const grams: string[] = []
  for (let i = 0; i <= s.length - 3; i++) grams.push(s.slice(i, i + 3))
  return grams
}

function tf(terms: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of terms) m.set(t, (m.get(t) ?? 0) + 1)
  return m
}

export function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (const v of a.values()) na += v * v
  for (const v of b.values()) nb += v * v
  if (na === 0 || nb === 0) return 0
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const [k, v] of small) {
    const o = large.get(k)
    if (o) dot += v * o
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

function sharedKeys(a: Map<string, number>, b: Map<string, number>): string[] {
  const out: string[] = []
  for (const k of a.keys()) if (b.has(k)) out.push(k)
  out.sort()
  return out
}

function explain(hit: Omit<RetrievalHit, 'explanation'>): string {
  if (hit.method === 'lexical-cosine') {
    if (hit.sharedTerms.length === 0) {
      return `Lexical cosine ${hit.score.toFixed(3)} with no listed overlap (unexpected).`
    }
    return `Lexical cosine ${hit.score.toFixed(3)}. Shared terms: ${hit.sharedTerms.join(', ')}.`
  }
  return `No shared words, so character 3-gram cosine ${hit.score.toFixed(3)} was used. Shared 3-grams: ${
    hit.sharedTerms.slice(0, 8).join(', ') || '(none)'
  }${hit.sharedTerms.length > 8 ? ', …' : ''}.`
}

export function scoreChunk(query: string, chunk: MemoryChunk): RetrievalHit {
  const qWords = tf(wordTerms(query))
  const cWords = tf(wordTerms(chunk.text + ' ' + (chunk.title ?? '')))
  const sharedWords = sharedKeys(qWords, cWords)
  if (sharedWords.length > 0) {
    const score = cosine(qWords, cWords)
    const base = {
      chunk,
      score,
      method: 'lexical-cosine' as const,
      sharedTerms: sharedWords,
    }
    return { ...base, explanation: explain(base) }
  }
  const qg = tf(charTrigrams(query))
  const cg = tf(charTrigrams(chunk.text + ' ' + (chunk.title ?? '')))
  const sharedGrams = sharedKeys(qg, cg)
  const score = cosine(qg, cg)
  const base = {
    chunk,
    score,
    method: 'char-3gram-cosine' as const,
    sharedTerms: sharedGrams,
  }
  return { ...base, explanation: explain(base) }
}

export function retrieve(
  query: string,
  store: MemoryChunk[],
  topK: number = DEFAULT_TOP_K_RETRIEVE,
  minScore = 0,
): RetrievalResult {
  const ranked = store.map((chunk) => scoreChunk(query, chunk))
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.chunk.id < b.chunk.id ? -1 : a.chunk.id > b.chunk.id ? 1 : 0
  })
  const k = Math.max(0, topK)
  const eligible = ranked.filter((h) => h.score >= minScore)
  return {
    query,
    topK: k,
    ranked,
    hits: eligible.slice(0, k),
  }
}
