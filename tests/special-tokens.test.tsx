/** @vitest-environment jsdom */
import ranks from 'js-tiktoken/ranks/cl100k_base'
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { pipelinePresets } from '../src/fixtures'
import { pipelineInputFromPreset } from '../src/fixtures/run'
import { detokenize, runPipeline, tokenize, type Tokenizer } from '../src/sim'
import { App } from '../src/ui/App'
import { getTokenizer } from './helpers'

const SPECIAL = Object.keys(ranks.special_tokens)
const SPECIAL_IDS = new Set(Object.values(ranks.special_tokens))
const SAMPLE = 'Hi <|endoftext|> and <|fim_prefix|>'
let tok: Tokenizer

beforeAll(async () => {
  tok = await getTokenizer()
})

describe('special token strings in the tokenizer', () => {
  it('covers every cl100k_base special token', () => {
    expect(SPECIAL).toEqual(expect.arrayContaining(['<|endoftext|>', '<|fim_prefix|>', '<|fim_middle|>', '<|fim_suffix|>', '<|endofprompt|>']))
  })

  it.each(SPECIAL)('encodes %s as ordinary text', (special) => {
    for (const text of [special, `before ${special} after 🌍`, special + special]) {
      const ids = tok.encode(text)
      expect(ids.length).toBeGreaterThan(1)
      expect(ids.some((id) => SPECIAL_IDS.has(id))).toBe(false)
      expect(tok.decode(ids)).toBe(text)
      const spans = tokenize(text, tok)
      expect(spans[0]!.start).toBe(0)
      expect(spans.at(-1)!.end).toBe(text.length)
      expect(detokenize(spans, tok)).toBe(text)
    }
  })

  it('leaves ordinary encoding unchanged', () => {
    expect(tok.encode('hello world')).toEqual([15339, 1917])
  })

  it('runs every pipeline preset with special token strings', () => {
    for (const preset of pipelinePresets) {
      const input = pipelineInputFromPreset(preset)
      const userText = `${input.userText} ${SPECIAL.join(' ')}`
      const result = runPipeline({ ...input, userText }, tok)
      expect(detokenize(result.tokens, tok)).toBe(userText)
      expect(() => runPipeline({ ...input, userText, script: null }, tok)).not.toThrow()
    }
  })
})

describe('special token strings in the UI', () => {
  let host: HTMLDivElement
  const wait = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
  const all = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)]
  const text = (sel: string) => host.querySelector(sel)?.textContent ?? ''

  async function mount(mode: string) {
    window.history.replaceState(null, '', `/?mode=${mode}`)
    act(() => render(<App />, host))
    await wait()
    await wait()
  }
  async function click(el: HTMLElement | undefined) {
    if (!el) throw new Error('Missing element to click')
    act(() => el.click())
    await wait()
  }
  async function type(value: string, index = 0) {
    const el = host.querySelectorAll('textarea')[index]!
    act(() => {
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await wait()
  }
  /** Waits out the input debounce. */
  async function until(check: () => void) {
    for (let i = 0; i < 40; i++) {
      try {
        return check()
      } catch {
        await wait(50)
      }
    }
    check()
  }

  beforeEach(() => {
    localStorage.clear()
    host = document.createElement('div')
    document.body.appendChild(host)
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ liveAvailable: false })))
  })
  afterEach(() => {
    act(() => render(null, host))
    host.remove()
    vi.unstubAllGlobals()
  })

  it('works in Simple and carries over to Advanced', async () => {
    await mount('simple')
    await click(all('.simple-slides button')[1])
    await type(SAMPLE)
    expect(text('.simple-big')).toContain(`${tok.encode(SAMPLE).length} tokens`)
    expect(text('.simple-tokens')).toBe(SAMPLE)
    await click(all('[data-mode="advanced"]')[0])
    expect(text('.cost b')).toBe(String(tok.encode(SAMPLE).length))
    await click(all('[data-mode="simple"]')[0])
    await click(all('.simple-progress button')[5])
    await click(all('.simple-slides button')[1])
    await click(all('button').find((b) => b.textContent === 'Needs a note'))
    await type(SAMPLE)
    await until(() => expect(text('.simple-stages')).toContain(`${tok.encode(SAMPLE).length} tokens in your question`))
  })

  it('works in the Advanced Tokenization and Pipeline labs', async () => {
    await mount('advanced')
    const count = tok.encode(SAMPLE).length
    await type(SAMPLE)
    await type('<|endofprompt|>', 1)
    await until(() => {
      expect(text('.source')).toBe(SAMPLE)
      expect(text('.cost b')).toBe(String(count))
      expect(host.textContent).toContain(`right ${tok.encode('<|endofprompt|>').length} tokens`)
    })
    await click(all('nav.nav button').find((b) => b.textContent === 'Pipeline'))
    await type(SAMPLE)
    expect(text('h2')).toBe('Full Pipeline')
    await until(() => expect(text('.stage p')).toBe(SAMPLE))
    const chips = all('.chip').map((c) => c.firstChild?.textContent ?? '').join('')
    expect(chips).toContain('<|endoftext|>')
    expect(host.textContent).not.toContain('#100257')
  })
})
