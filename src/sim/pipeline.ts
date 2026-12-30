import { assemble } from './assemble'
import { mulberry32 } from './prng'
import { retrieve } from './retrieve'
import { sampleStep, topBars } from './sample'
import { teachingDistribution, type ScriptedReply } from './teaching'
import { detokenize, tokenize } from './tokenize'
import { fitWindow, tokenizeMessages } from './window'
import type {
  AssembledPrompt,
  ChatMessage,
  MemoryChunk,
  RankedProb,
  RetrievalInsert,
  RetrievalResult,
  SampleParams,
  SampleStep,
  TeachingDistribution,
  Tokenizer,
  WindowFit,
  WindowPolicy,
} from './types'
import {
  DEFAULT_REPLY_RESERVE,
  DEFAULT_SEED,
  DEFAULT_TOP_K_RETRIEVE,
  DEFAULT_WINDOW,
  STOP_TOKEN_ID,
} from './types'

export interface PipelineInput {
  presetId: string
  userText: string
  system?: string
  history?: ChatMessage[]
  store?: MemoryChunk[]
  retrieveTopK?: number
  minScore?: number
  memoryOff?: boolean
  insert?: RetrievalInsert
  windowSize?: number
  replyReserve?: number
  policy?: WindowPolicy
  sample?: Partial<SampleParams>
  seed?: number
  maxNewTokens?: number
  script?: ScriptedReply | null
  extraMessages?: ChatMessage[]
  preserveOrder?: boolean
  orderedMessages?: ChatMessage[]
}

export interface PipelineResult {
  presetId: string
  seed: number
  userText: string
  tokens: ReturnType<typeof tokenize>
  assembledTokens: ReturnType<typeof tokenize>
  assembledBeforeWindow: AssembledPrompt
  window: WindowFit
  retrieval: RetrievalResult | null
  assembled: AssembledPrompt
  promptTokens: ReturnType<typeof tokenize>
  steps: SampleStep[]
  sampledIds: number[]
  sampledText: string
  outputText: string
  teaching: TeachingDistribution[]
  bars: RankedProb[][]
  dropIds: string[]
  chunkIds: string[]
}

function defaultSample(partial?: Partial<SampleParams>): SampleParams {
  return {
    temperature: partial?.temperature ?? 0.7,
    topK: partial?.topK === undefined ? 8 : partial.topK,
    topP: partial?.topP === undefined ? 0.9 : partial.topP,
  }
}

export function runPipeline(input: PipelineInput, tokenizer: Tokenizer): PipelineResult {
  const seed = input.seed ?? DEFAULT_SEED
  const windowSize = input.windowSize ?? DEFAULT_WINDOW
  const replyReserve = input.replyReserve ?? DEFAULT_REPLY_RESERVE
  const policy = input.policy ?? 'drop-oldest-history'
  const insert = input.insert ?? 'before-user'
  const sample = defaultSample(input.sample)
  const maxNew = input.maxNewTokens ?? replyReserve

  const tokens = tokenize(input.userText, tokenizer)
  const history = input.history ?? []
  const systemMsgs: ChatMessage[] = input.system
    ? [{ id: 'system', role: 'system', content: input.system }]
    : []
  const userMsg: ChatMessage = { id: 'user-latest', role: 'user', content: input.userText }
  const extras = input.extraMessages ?? []

  const preRetrieve: ChatMessage[] = input.orderedMessages ?? [...systemMsgs, ...history, ...extras, userMsg]
  const retrieval =
    !input.memoryOff && input.store && input.store.length > 0
      ? retrieve(input.userText, input.store, input.retrieveTopK ?? DEFAULT_TOP_K_RETRIEVE, input.minScore ?? 0)
      : null
  const retrievedChunks = retrieval ? retrieval.hits.map((h) => h.chunk) : []
  const assembled = assemble(preRetrieve, retrievedChunks, insert, Boolean(input.preserveOrder || input.orderedMessages))
  const assembledTokens = tokenize(assembled.flatText, tokenizer)
  const window = fitWindow(assembled.messages, tokenizer, { windowSize, replyReserve, policy })
  const keptMessages = window.kept.map(({ id, role, content }) => ({ id, role, content }))
  const keptAssembled = {
    messages: keptMessages,
    insert,
    flatText: keptMessages.map((m) => `[${m.role}]\n${m.content}`).join('\n\n'),
  }
  const promptTokens = tokenize(keptAssembled.flatText, tokenizer)

  const rng = mulberry32(seed)
  const steps: SampleStep[] = []
  const teaching: TeachingDistribution[] = []
  const bars: RankedProb[][] = []
  const sampledIds: number[] = []
  let generated = ''

  for (let i = 0; i < maxNew; i++) {
    const dist = teachingDistribution({
      tokenizer,
      context: keptAssembled.flatText,
      generated,
      script: input.script ?? null,
    })
    teaching.push(dist)
    const step = sampleStep(dist.candidates, sample, rng, i)
    steps.push(step)
    bars.push(topBars(step, 12))
    if (step.chosen.id === STOP_TOKEN_ID) break
    sampledIds.push(step.chosen.id)
    generated += tokenizer.decode([step.chosen.id])
  }

  const sampledText = generated
  const outputText = detokenize(
    sampledIds.map((id) => ({ id, text: tokenizer.decode([id]), start: 0, end: 0 })),
    tokenizer,
  )

  return {
    presetId: input.presetId,
    seed,
    userText: input.userText,
    tokens,
    assembledTokens,
    assembledBeforeWindow: assembled,
    window,
    retrieval,
    assembled: keptAssembled,
    promptTokens,
    steps,
    sampledIds,
    sampledText,
    outputText,
    teaching,
    bars,
    dropIds: window.drops.map((d) => d.messageId),
    chunkIds: retrievedChunks.map((c) => c.id),
  }
}

export function pipelineDeterminismView(result: PipelineResult) {
  return {
    tokens: result.assembledTokens,
    userTokens: result.tokens,
    drops: result.window.drops,
    chunkIds: result.chunkIds,
    sampledIds: result.sampledIds,
    sampledText: result.sampledText,
    outputText: result.outputText,
    used: result.window.used,
    keptIds: result.window.kept.map((m) => m.id),
  }
}

export { tokenizeMessages }
