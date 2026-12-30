import { tokenize } from './tokenize'
import type {
  ChatMessage,
  DropRecord,
  Role,
  TokenizedMessage,
  Tokenizer,
  WindowFit,
  WindowPolicy,
} from './types'
import { DEFAULT_REPLY_RESERVE, DEFAULT_WINDOW } from './types'

export function tokenizeMessages(messages: ChatMessage[], tokenizer: Tokenizer): TokenizedMessage[] {
  return messages.map((m) => ({ ...m, tokens: tokenize(m.content, tokenizer) }))
}

export interface DensityCell {
  index: number
  tokenCount: number
  roles: Record<Role, number>
  dominantRole: Role | null
}

export function densityCells(
  messages: ChatMessage[],
  tokenizer: Tokenizer,
  cellSize = 16,
): { totalTokens: number; cells: DensityCell[] } {
  const tokenized = tokenizeMessages(messages, tokenizer)
  const flat: Role[] = []
  for (const message of tokenized) {
    for (let i = 0; i < message.tokens.length; i++) flat.push(message.role)
  }
  const size = Math.max(1, cellSize)
  const cells: DensityCell[] = []
  for (let start = 0; start < flat.length; start += size) {
    const slice = flat.slice(start, start + size)
    const roles: Record<Role, number> = { system: 0, user: 0, assistant: 0, memory: 0 }
    for (const role of slice) roles[role] += 1
    let dominantRole: Role | null = null
    let best = 0
    for (const role of ['system', 'user', 'assistant', 'memory'] as Role[]) {
      if (roles[role] > best) {
        best = roles[role]
        dominantRole = role
      }
    }
    cells.push({
      index: cells.length,
      tokenCount: slice.length,
      roles,
      dominantRole,
    })
  }
  return { totalTokens: flat.length, cells }
}

function previewOf(content: string): string {
  const t = content.replace(/\s+/g, ' ').trim()
  return t.length <= 72 ? t : `${t.slice(0, 69)}...`
}

function isHistory(role: Role): boolean {
  return role === 'user' || role === 'assistant'
}

function lastUserId(kept: TokenizedMessage[]): string | null {
  for (let i = kept.length - 1; i >= 0; i--) {
    if (kept[i]!.role === 'user') return kept[i]!.id
  }
  return null
}

function pickDropIndex(kept: TokenizedMessage[], policy: WindowPolicy): number {
  if (kept.length === 0) return -1
  if (policy === 'drop-from-start') return 0
  const pinnedUser = lastUserId(kept)
  const droppableHistory = (i: number) => isHistory(kept[i]!.role) && kept[i]!.id !== pinnedUser
  if (policy === 'drop-memory-first') {
    const mem = kept.findIndex((m) => m.role === 'memory')
    if (mem >= 0) return mem
  }
  for (let i = 0; i < kept.length; i++) {
    if (droppableHistory(i)) return i
  }
  const mem = kept.findIndex((m) => m.role === 'memory')
  if (mem >= 0) return mem
  const sys = kept.findIndex((m) => m.role === 'system')
  if (sys >= 0) return sys
  if (pinnedUser) {
    const u = kept.findIndex((m) => m.id === pinnedUser)
    if (u >= 0) return u
  }
  return 0
}

function reasonFor(msg: TokenizedMessage, policy: WindowPolicy, pinnedUser: string | null): string {
  if (policy === 'drop-from-start') return 'drop-from-start'
  if (msg.role === 'system') return 'over-budget-system'
  if (pinnedUser && msg.id === pinnedUser) return 'over-budget-latest-user'
  if (msg.role === 'memory') return policy === 'drop-memory-first' ? 'drop-memory-first' : 'over-budget-memory'
  if (policy === 'drop-memory-first') return 'drop-oldest-history'
  return policy
}

export function fitWindow(
  messages: ChatMessage[],
  tokenizer: Tokenizer,
  options?: {
    windowSize?: number
    replyReserve?: number
    policy?: WindowPolicy
  },
): WindowFit {
  const windowSize = options?.windowSize ?? DEFAULT_WINDOW
  const replyReserve = options?.replyReserve ?? DEFAULT_REPLY_RESERVE
  const policy = options?.policy ?? 'drop-oldest-history'
  const budget = Math.max(0, windowSize - replyReserve)
  const tokenized = tokenizeMessages(messages, tokenizer)
  const kept = [...tokenized]
  const dropped: TokenizedMessage[] = []
  const drops: DropRecord[] = []

  const usedOf = (list: TokenizedMessage[]) => list.reduce((n, m) => n + m.tokens.length, 0)

  while (usedOf(kept) > budget) {
    const pinnedUser = lastUserId(kept)
    const idx = pickDropIndex(kept, policy)
    if (idx < 0) break
    const [msg] = kept.splice(idx, 1)
    if (!msg) break
    dropped.push(msg)
    drops.push({
      messageId: msg.id,
      role: msg.role,
      reason: reasonFor(msg, policy, pinnedUser),
      tokenCount: msg.tokens.length,
      preview: previewOf(msg.content),
    })
  }

  const used = usedOf(kept)
  return {
    windowSize,
    replyReserve,
    budget,
    used,
    policy,
    kept,
    dropped,
    drops,
    overflow: used > budget,
  }
}
