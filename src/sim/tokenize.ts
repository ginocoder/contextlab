import type { TokenSpan, Tokenizer } from './types'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: false })

function bytesHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => `\\x${b.toString(16).padStart(2, '0')}`).join('')
}

/** Map each UTF-8 byte of `text` to the UTF-16 [start, end) of the character that owns it. */
export function utf8ByteCharMap(text: string): { starts: Int32Array; ends: Int32Array; bytes: Uint8Array } {
  const bytes = encoder.encode(text)
  const starts = new Int32Array(bytes.length)
  const ends = new Int32Array(bytes.length)
  let bi = 0
  for (let ci = 0; ci < text.length; ) {
    const cp = text.codePointAt(ci)!
    const ch = String.fromCodePoint(cp)
    const blen = encoder.encode(ch).length
    const utf16 = ch.length
    for (let k = 0; k < blen; k++) {
      starts[bi + k] = ci
      ends[bi + k] = ci + utf16
    }
    bi += blen
    ci += utf16
  }
  return { starts, ends, bytes }
}

export function tokenize(text: string, tokenizer: Tokenizer): TokenSpan[] {
  if (text.length === 0) return []
  const ids = tokenizer.encode(text)
  const { starts, ends, bytes } = utf8ByteCharMap(text)
  const spans: TokenSpan[] = []
  let offset = 0
  for (const id of ids) {
    const tb = tokenizer.tokenBytes(id)
    const startByte = offset
    const endByte = offset + tb.length
    if (endByte > bytes.length) {
      throw new Error(`Token ${id} walks past the end of the UTF-8 input`)
    }
    for (let i = 0; i < tb.length; i++) {
      if (tb[i] !== bytes[startByte + i]) {
        throw new Error(`Token ${id} bytes do not match the source text at byte ${startByte + i}`)
      }
    }
    offset = endByte
    const start = tb.length === 0 ? (starts[startByte] ?? text.length) : starts[startByte]!
    const end = tb.length === 0 ? start : ends[endByte - 1]!
    const decoded = decoder.decode(tb)
    const display = decoded.length === 0 || decoded.includes('\uFFFD') ? bytesHex(tb) : decoded
    spans.push({ id, text: display, start, end })
  }
  if (offset !== bytes.length) {
    throw new Error('Token bytes did not cover the full input')
  }
  return spans
}

export function detokenize(tokens: TokenSpan[], tokenizer: Tokenizer): string {
  const ids = tokens.map((t) => t.id).filter((id) => id >= 0)
  return tokenizer.decode(ids)
}

export function tokenCount(text: string, tokenizer: Tokenizer): number {
  return tokenizer.encode(text).length
}
