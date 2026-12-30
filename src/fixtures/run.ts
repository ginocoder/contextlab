import { runPipeline, type PipelineResult } from '../sim/pipeline'
import type { Tokenizer } from '../sim/types'
import { FIXTURE_SEED, pipelinePresetById, type PipelinePreset } from './index'

export function pipelineInputFromPreset(preset: PipelinePreset, seed = FIXTURE_SEED) {
  return {
    presetId: preset.id,
    userText: preset.userText,
    system: preset.system,
    history: preset.history,
    store: preset.store,
    retrieveTopK: preset.retrieveTopK,
    minScore: preset.minScore ?? 0,
    memoryOff: preset.memoryOff,
    insert: preset.insert,
    windowSize: preset.windowSize,
    replyReserve: preset.replyReserve,
    policy: preset.policy,
    sample: preset.sample,
    seed,
    script: preset.script,
    preserveOrder: preset.preserveOrder,
    orderedMessages: preset.orderedMessages,
  }
}

export function runPreset(presetId: string, tokenizer: Tokenizer, seed = FIXTURE_SEED): PipelineResult {
  return runPipeline(pipelineInputFromPreset(pipelinePresetById(presetId), seed), tokenizer)
}
