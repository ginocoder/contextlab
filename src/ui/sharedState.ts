import { useEffect } from 'preact/hooks'
import {
  memoryPresets,
  orderingPresets,
  pipelinePresets,
  samplingPresets,
  tokenizationPresets,
  windowPresets,
  type OrderingCard,
} from '../fixtures'
import type { RetrievalInsert, SampleParams, WindowPolicy } from '../sim/types'

export type Concept = 'tokenization' | 'windows' | 'memory' | 'ordering' | 'sampling' | 'pipeline'

export interface ConceptInputs {
  tokenization: { presetId: string; text: string; compare: string }
  windows: { presetId: string; policy: WindowPolicy }
  memory: { presetId: string; topK: number; minScore: number; memoryOff: boolean; insert: RetrievalInsert }
  ordering: { presetId: string; cards: OrderingCard[] }
  sampling: { presetId: string; params: SampleParams; seed: number }
  pipeline: { presetId: string; text: string; insert: RetrievalInsert }
}

/** Optional bridge between an Advanced lab and the shell. Omitted inside the Tour. */
export interface LabSync<C extends Concept> {
  initial?: ConceptInputs[C]
  report: (inputs: ConceptInputs[C]) => void
}

export function useLabReport<C extends Concept>(sync: LabSync<C> | undefined, inputs: ConceptInputs[C]) {
  useEffect(() => {
    sync?.report(inputs)
  })
}

export function findPreset<T extends { id: string }>(presets: T[], id: string): T {
  return presets.find((p) => p.id === id) ?? presets[0]!
}

export const inputsFromPreset: { [C in Concept]: (id: string) => ConceptInputs[C] } = {
  tokenization: (id) => {
    const p = findPreset(tokenizationPresets, id)
    return { presetId: p.id, text: p.text, compare: p.compareText ?? '' }
  },
  windows: (id) => {
    const p = findPreset(windowPresets, id)
    return { presetId: p.id, policy: p.policy }
  },
  memory: (id) => {
    const p = findPreset(memoryPresets, id)
    return { presetId: p.id, topK: p.topK, minScore: p.minScore, memoryOff: Boolean(p.memoryOff), insert: p.insert }
  },
  ordering: (id) => {
    const p = findPreset(orderingPresets, id)
    return { presetId: p.id, cards: p.cardsA }
  },
  sampling: (id) => {
    const p = findPreset(samplingPresets, id)
    return { presetId: p.id, params: p.sample, seed: p.seed }
  },
  pipeline: (id) => {
    const p = findPreset(pipelinePresets, id)
    return { presetId: p.id, text: p.userText, insert: p.insert }
  },
}
