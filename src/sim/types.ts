export type Role = 'system' | 'user' | 'assistant' | 'memory'

export type WindowPolicy =
  | 'drop-oldest-history'
  | 'drop-from-start'
  | 'drop-memory-first'

export type RetrievalInsert = 'after-system' | 'before-user' | 'after-user'

export interface TokenSpan {
  id: number
  text: string
  start: number
  end: number
}

export interface ChatMessage {
  id: string
  role: Role
  content: string
}

export interface TokenizedMessage extends ChatMessage {
  tokens: TokenSpan[]
}

export interface DropRecord {
  messageId: string
  role: Role
  reason: string
  tokenCount: number
  preview: string
}

export interface WindowFit {
  windowSize: number
  replyReserve: number
  budget: number
  used: number
  policy: WindowPolicy
  kept: TokenizedMessage[]
  dropped: TokenizedMessage[]
  drops: DropRecord[]
  overflow: boolean
}

export interface MemoryChunk {
  id: string
  text: string
  title?: string
}

export interface RetrievalHit {
  chunk: MemoryChunk
  score: number
  method: 'lexical-cosine' | 'char-3gram-cosine'
  sharedTerms: string[]
  explanation: string
}

export interface RetrievalResult {
  query: string
  topK: number
  hits: RetrievalHit[]
  ranked: RetrievalHit[]
}

export interface AssembledPrompt {
  messages: ChatMessage[]
  insert: RetrievalInsert
  flatText: string
}

export interface Candidate {
  id: number
  text: string
  logit: number
}

export interface TeachingDistribution {
  source: 'scripted-reply' | 'open-ended-simulation-fallback'
  contextPreview: string
  candidates: Candidate[]
  honesty: string
}

export interface SampleParams {
  temperature: number
  topK: number | null
  topP: number | null
}

export interface RankedProb {
  id: number
  text: string
  probability: number
}

export interface SampleStep {
  index: number
  params: SampleParams
  raw: RankedProb[]
  afterTemperature: RankedProb[]
  afterTopK: RankedProb[]
  afterTopP: RankedProb[]
  chosen: RankedProb
  greedy: boolean
}

export interface Tokenizer {
  encode(text: string): number[]
  decode(ids: number[]): string
  tokenBytes(id: number): Uint8Array
}

export const DEFAULT_WINDOW = 64
export const DEFAULT_REPLY_RESERVE = 16
export const DEFAULT_SEED = 42
export const DEFAULT_TOP_K_RETRIEVE = 2
export const STOP_TOKEN_ID = -1
export const STOP_TOKEN_TEXT = '[stop]'
export const TOKENIZER_LABEL = 'Tokenizer: cl100k_base (local)'
