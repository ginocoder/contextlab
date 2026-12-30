import { describe, expect, it, beforeAll } from 'vitest'
import { pipelineDeterminismView } from '../src/sim/pipeline'
import { pipelinePresets } from '../src/fixtures'
import { runPreset } from '../src/fixtures/run'
import { getTokenizer } from './helpers'
import type { Tokenizer } from '../src/sim/types'
import { PIPELINE_GOLDENS } from './frozen-goldens'

let tok: Tokenizer

beforeAll(async () => {
  tok = await getTokenizer()
})

describe('full-pipeline determinism', () => {
  for (const preset of pipelinePresets) {
    it(`replays ${preset.name} with the same seed`, () => {
      const a = pipelineDeterminismView(runPreset(preset.id, tok, 42))
      const b = pipelineDeterminismView(runPreset(preset.id, tok, 42))
      expect(a).toEqual(b)
      const golden = PIPELINE_GOLDENS[preset.id as keyof typeof PIPELINE_GOLDENS]
      expect(a.userTokens.map((t) => t.id)).toEqual([...golden.tokenIds])
      expect(a.tokens.map((t) => t.id)).toEqual([...golden.assembledTokenIds])
      expect(a.tokens.length).toBeGreaterThan(a.userTokens.length)
      expect(a.drops.map((d) => d.messageId)).toEqual([...golden.dropIds])
      expect(a.chunkIds).toEqual([...golden.chunkIds])
      expect(a.sampledText).toBe(golden.sampledText)
      expect(b.tokens).toEqual(a.tokens)
      expect(b.userTokens).toEqual(a.userTokens)
      expect(b.drops).toEqual(a.drops)
      expect(b.chunkIds).toEqual(a.chunkIds)
      expect(b.sampledText).toBe(a.sampledText)
    })
  }

  it('Too much history actually drops messages', () => {
    const view = pipelineDeterminismView(runPreset('pipe-history', tok, 42))
    expect(view.drops.length).toBeGreaterThan(0)
  })

  it('Forgot the handbook retrieves the leave chunk', () => {
    const view = pipelineDeterminismView(runPreset('pipe-handbook', tok, 42))
    expect(view.chunkIds[0]).toBe('hb-leave')
  })

  it('Rules last keeps rules after the question', () => {
    const result = runPreset('pipe-rules-last', tok, 42)
    const ids = result.assembled.messages.map((m) => m.id)
    expect(ids.indexOf('user-latest')).toBeLessThan(ids.indexOf('system'))
  })

  it('tokenizes the assembled prompt, including system and retrieved chunks', () => {
    const result = runPreset('pipe-handbook', tok, 42)
    const flat = result.assembledBeforeWindow.flatText
    expect(flat).toContain('[system]')
    expect(flat).toContain('[memory]')
    expect(flat).toContain('[user]')
    expect(result.assembledTokens.map((t) => t.id)).toEqual(tok.encode(flat))
    expect(result.window.drops.every((d) => d.reason.length > 0)).toBe(true)
  })
})
