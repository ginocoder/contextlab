import type { Candidate, RankedProb, SampleParams, SampleStep } from './types'

export function softmax(logits: number[], temperature: number): number[] {
  if (logits.length === 0) return []
  if (temperature <= 0) {
    throw new Error('softmax temperature must be > 0; use greedy for temperature 0')
  }
  const scaled = logits.map((z) => z / temperature)
  const max = Math.max(...scaled)
  const exps = scaled.map((z) => Math.exp(z - max))
  const sum = exps.reduce((a, b) => a + b, 0)
  return exps.map((e) => e / sum)
}

function byProbThenId(a: RankedProb, b: RankedProb): number {
  if (b.probability !== a.probability) return b.probability - a.probability
  return a.id - b.id
}

export function renormalize(items: RankedProb[]): RankedProb[] {
  const sum = items.reduce((n, x) => n + x.probability, 0)
  if (sum <= 0) {
    const u = items.length === 0 ? 0 : 1 / items.length
    return items.map((x) => ({ ...x, probability: u }))
  }
  return items.map((x) => ({ ...x, probability: x.probability / sum }))
}

export function applyTopK(items: RankedProb[], k: number | null): RankedProb[] {
  if (k == null || k <= 0 || k >= items.length) return renormalize(items)
  const sorted = items.slice().sort(byProbThenId)
  const kept = sorted.slice(0, k).map((x) => ({ ...x }))
  const keptIds = new Set(kept.map((x) => x.id))
  const zeros = items.filter((x) => !keptIds.has(x.id)).map((x) => ({ ...x, probability: 0 }))
  return renormalize([...kept, ...zeros]).sort(byProbThenId)
}

export function applyTopP(items: RankedProb[], p: number | null): RankedProb[] {
  if (p == null || p <= 0 || p >= 1) return renormalize(items)
  const sorted = items.slice().sort(byProbThenId)
  const kept: RankedProb[] = []
  let cum = 0
  for (const item of sorted) {
    kept.push({ ...item })
    cum += item.probability
    if (cum >= p) break
  }
  const keptIds = new Set(kept.map((x) => x.id))
  const zeros = items.filter((x) => !keptIds.has(x.id)).map((x) => ({ ...x, probability: 0 }))
  return renormalize([...kept, ...zeros]).sort(byProbThenId)
}

export function greedyPick(candidates: Candidate[]): Candidate {
  let best = candidates[0]!
  for (const c of candidates) {
    if (c.logit > best.logit) best = c
    else if (c.logit === best.logit && c.id < best.id) best = c
  }
  return best
}

/** Rank teaching candidates for display bars. Temperature 1 reuses softmax. */
export function rankDisplayBars(candidates: Candidate[], limit = 10): RankedProb[] {
  return distributionFromLogits(candidates, 1).slice(0, Math.max(0, limit))
}

export function distributionFromLogits(candidates: Candidate[], temperature: number): RankedProb[] {
  if (temperature <= 0) {
    const winner = greedyPick(candidates)
    return candidates
      .map((c) => ({
        id: c.id,
        text: c.text,
        probability: c.id === winner.id ? 1 : 0,
      }))
      .sort(byProbThenId)
  }
  const probs = softmax(
    candidates.map((c) => c.logit),
    temperature,
  )
  return candidates
    .map((c, i) => ({ id: c.id, text: c.text, probability: probs[i]! }))
    .sort(byProbThenId)
}

export function sampleFrom(
  items: RankedProb[],
  rng: () => number,
): RankedProb {
  const live = items.filter((x) => x.probability > 0).sort(byProbThenId)
  if (live.length === 0) return items.slice().sort(byProbThenId)[0]!
  const r = rng()
  let acc = 0
  for (const item of live) {
    acc += item.probability
    if (r < acc) return item
  }
  return live[live.length - 1]!
}

export function sampleStep(
  candidates: Candidate[],
  params: SampleParams,
  rng: () => number,
  index: number,
): SampleStep {
  if (candidates.length === 0) {
    throw new Error('sampleStep requires at least one candidate')
  }
  const greedy = params.temperature <= 0
  const raw = distributionFromLogits(candidates, greedy ? 1 : params.temperature)
  const afterTemperature = greedy
    ? distributionFromLogits(candidates, 0)
    : distributionFromLogits(candidates, params.temperature)
  const afterTopK = greedy ? afterTemperature : applyTopK(afterTemperature, params.topK)
  const afterTopP = greedy ? afterTopK : applyTopP(afterTopK, params.topP)
  const chosen = greedy
    ? (() => {
        const w = greedyPick(candidates)
        return { id: w.id, text: w.text, probability: 1 }
      })()
    : sampleFrom(afterTopP, rng)
  return {
    index,
    params: { ...params },
    raw,
    afterTemperature,
    afterTopK,
    afterTopP,
    chosen,
    greedy,
  }
}

export function topBars(step: SampleStep, n = 12): RankedProb[] {
  return step.afterTopP.filter((x) => x.probability > 0).slice(0, Math.max(8, Math.min(12, n)))
}
