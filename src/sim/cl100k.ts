import type { Tokenizer } from './types'

type TiktokenLike = {
  encode(text: string, allowedSpecial: string[], disallowedSpecial: Set<string>): number[]
  decode(ids: number[]): string
  textMap: Map<number, Uint8Array>
}

let cached: Tokenizer | null = null
let loading: Promise<Tokenizer> | null = null

/** Empty, so text such as `<|endoftext|>` is encoded as ordinary text instead of throwing. */
const NO_DISALLOWED_SPECIAL = new Set<string>()

function wrap(enc: TiktokenLike): Tokenizer {
  return {
    encode: (text) => enc.encode(text, [], NO_DISALLOWED_SPECIAL),
    decode: (ids) => enc.decode(ids),
    tokenBytes: (id) => {
      const bytes = enc.textMap.get(id)
      if (!bytes) throw new Error(`Unknown cl100k_base token id ${id}`)
      return bytes
    },
  }
}

/** Lazy-load cl100k_base ranks. Safe to call from the browser or Node tests. */
export async function loadCl100k(): Promise<Tokenizer> {
  if (cached) return cached
  if (!loading) {
    loading = (async () => {
      const [{ Tiktoken }, ranksMod] = await Promise.all([
        import('js-tiktoken/lite'),
        import('js-tiktoken/ranks/cl100k_base'),
      ])
      const ranks = ranksMod.default
      cached = wrap(new Tiktoken(ranks) as unknown as TiktokenLike)
      return cached
    })()
  }
  return loading
}

export function tokenizerLabel(): string {
  return 'Tokenizer: cl100k_base (local)'
}
