import { loadCl100k } from '../src/sim/cl100k'
import type { Tokenizer } from '../src/sim/types'

let tokenizer: Tokenizer | null = null

export async function getTokenizer(): Promise<Tokenizer> {
  if (!tokenizer) tokenizer = await loadCl100k()
  return tokenizer
}
