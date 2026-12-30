import type { AssembledPrompt, ChatMessage, MemoryChunk, RetrievalInsert } from './types'

export function memoryMessages(chunks: MemoryChunk[]): ChatMessage[] {
  return chunks.map((c) => ({
    id: `memory:${c.id}`,
    role: 'memory' as const,
    content: c.title ? `${c.title}: ${c.text}` : c.text,
  }))
}

export function assemble(
  messages: ChatMessage[],
  retrieved: MemoryChunk[],
  insert: RetrievalInsert = 'before-user',
  preserveOrder = false,
): AssembledPrompt {
  const mem = memoryMessages(retrieved)
  let ordered: ChatMessage[]
  if (preserveOrder) {
    const lastUser = [...messages].map((m, i) => ({ m, i })).reverse().find((x) => x.m.role === 'user')
    if (insert === 'after-system') {
      const sysEnd = messages.findIndex((m) => m.role !== 'system')
      const cut = sysEnd < 0 ? messages.length : sysEnd
      ordered = [...messages.slice(0, cut), ...mem, ...messages.slice(cut)]
    } else if (insert === 'after-user' || !lastUser) {
      ordered = [...messages, ...mem]
    } else {
      ordered = [...messages.slice(0, lastUser.i), ...mem, ...messages.slice(lastUser.i)]
    }
  } else {
    const system = messages.filter((m) => m.role === 'system')
    const rest = messages.filter((m) => m.role !== 'system')
    if (insert === 'after-system') {
      ordered = [...system, ...mem, ...rest]
    } else if (insert === 'after-user') {
      ordered = [...system, ...rest, ...mem]
    } else {
      const lastUser = [...rest].map((m, i) => ({ m, i })).reverse().find((x) => x.m.role === 'user')
      if (!lastUser) {
        ordered = [...system, ...rest, ...mem]
      } else {
        const before = rest.slice(0, lastUser.i)
        const after = rest.slice(lastUser.i)
        ordered = [...system, ...before, ...mem, ...after]
      }
    }
  }
  const flatText = ordered.map((m) => `[${m.role}]\n${m.content}`).join('\n\n')
  return { messages: ordered, insert, flatText }
}

export function reorderMessages(messages: ChatMessage[], from: number, to: number): ChatMessage[] {
  if (from === to || from < 0 || to < 0 || from >= messages.length || to >= messages.length) {
    return messages.slice()
  }
  const next = messages.slice()
  const [item] = next.splice(from, 1)
  if (!item) return messages.slice()
  next.splice(to, 0, item)
  return next
}

export function moveMessage(messages: ChatMessage[], index: number, delta: number): ChatMessage[] {
  return reorderMessages(messages, index, index + delta)
}
