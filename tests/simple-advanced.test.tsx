/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs'
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIXTURE_VERSION, tourStops, windowPresets } from '../src/fixtures'
import { runPreset } from '../src/fixtures/run'
import { simpleLessons } from '../src/fixtures/simple'
import type { Tokenizer } from '../src/sim/types'
import { fitWindow } from '../src/sim/window'
import { App } from '../src/ui/App'
import { VIEW_MODE_KEY } from '../src/ui/viewMode'
import { getTokenizer } from './helpers'

const LIVE_TEXT = 'LIVE_ONLY_PROVIDER_REPLY'
let tok: Tokenizer
let host: HTMLDivElement
let liveAvailable = false
let reply: 'logprobs' | 'nologprobs' | 'error' = 'logprobs'
let sent: Record<string, unknown>[] = []

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeAll(async () => {
  tok = await getTokenizer()
})

beforeEach(() => {
  liveAvailable = false
  reply = 'logprobs'
  sent = []
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  host = document.createElement('div')
  document.body.appendChild(host)
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (input === '/api/live/status') return json(liveAvailable ? { liveAvailable: true, model: 'mock' } : { liveAvailable: false })
    if (input === '/api/live/complete') {
      sent.push(JSON.parse(String(init?.body)))
      if (reply === 'error') return json({ error: 'mock provider failed' }, 502)
      return json({
        label: 'Live',
        text: LIVE_TEXT,
        model: 'mock',
        usage: { prompt_tokens: 24, completion_tokens: 8, total_tokens: 32 },
        logprobs: reply === 'logprobs' ? [{ token: 'Hello', logprob: -0.2, top: [{ token: 'Hello', logprob: -0.2 }] }] : null,
      })
    }
    throw new Error(`Unexpected fetch ${input}`)
  })
})

afterEach(() => {
  unmount()
  host.remove()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))
// Queries skip the hidden slide, as a learner would.
const $$ = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.closest('[hidden]'))
const $ = <T extends Element = HTMLElement>(sel: string) => ($$(sel)[0] as (T & HTMLElement) | undefined) ?? null
function text(sel = '.shell') {
  const copy = $(sel)?.cloneNode(true) as HTMLElement | undefined
  copy?.querySelectorAll('[hidden]').forEach((el) => el.remove())
  return copy?.textContent ?? ''
}
const heading = () => text('h2')
const badge = () => text('header .badge')
const mode = () => $('[role="radio"][aria-checked="true"]')?.dataset.mode

function unmount() {
  act(() => render(null, host))
}

async function mount(url?: string) {
  unmount()
  if (url) window.history.replaceState(null, '', url)
  act(() => render(<App />, host))
  await settle()
  await settle()
}

async function click(el: Element | null | undefined) {
  if (!el) throw new Error('Missing element to click')
  act(() => (el as HTMLElement).click())
  await settle()
}

function btn(label: string) {
  const found = $$('button').find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)
  if (!found) throw new Error(`Missing button ${label}`)
  return click(found)
}

async function input(sel: string, value: string) {
  const el = $<HTMLInputElement>(sel)!
  act(() => {
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }))
  })
  await settle()
}

async function key(el: Element, k: string) {
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
  await settle()
}

const value = (sel: string) => $<HTMLInputElement>(sel)!.value
const openLesson = (i: number) => click($$('.simple-progress button')[i])
const slide = (n: number) => click($$('.simple-slides button')[n - 1])
const slideNow = () => text('.simple-slide-count')
/** Opens a lesson on its Try it slide. */
async function lesson(i: number) {
  await openLesson(i)
  await slide(2)
}
const answer = (i: number) => {
  const { check } = simpleLessons[i]!
  return btn(check.choices[check.answer]!)
}
const wrongAnswer = (i: number) => {
  const { check } = simpleLessons[i]!
  return btn(check.choices[(check.answer + 1) % check.choices.length]!)
}
const toMode = (m: string) => click($(`[data-mode="${m}"]`))
const activePreset = () => text('.presets button[aria-pressed="true"]')

describe('view mode selection', () => {
  it('defaults to Simple and stores nothing until the user switches', async () => {
    await mount()
    expect(mode()).toBe('simple')
    expect(heading()).toBe('Tokens')
    expect(localStorage.length).toBe(0)
  })

  it('persists only the mode key in localStorage', async () => {
    await mount()
    await slide(2)
    await input('textarea', 'remember me')
    await toMode('advanced')
    expect(Object.keys(localStorage)).toEqual([VIEW_MODE_KEY])
    expect(localStorage.getItem(VIEW_MODE_KEY)).toBe('advanced')
    await mount()
    expect(mode()).toBe('advanced')
    await toMode('simple')
    expect(localStorage.getItem(VIEW_MODE_KEY)).toBe('simple')
    await mount()
    expect(mode()).toBe('simple')
  })

  it('lets ?mode= override the saved mode and ignores unknown values', async () => {
    localStorage.setItem(VIEW_MODE_KEY, 'simple')
    await mount('/?mode=advanced')
    expect(mode()).toBe('advanced')
    expect(heading()).toBe('Tokenization')
    localStorage.setItem(VIEW_MODE_KEY, 'advanced')
    await mount('/?mode=simple')
    expect(mode()).toBe('simple')
    await toMode('advanced')
    expect(window.location.search).toBe('?mode=advanced')
    localStorage.setItem(VIEW_MODE_KEY, 'simple')
    await mount('/?mode=other')
    expect(mode()).toBe('simple')
  })

  it('is a radiogroup beside the badge that arrow keys operate', async () => {
    await mount()
    const group = $('[role="radiogroup"]')!
    expect(group.parentElement).toBe($('header .badge')!.parentElement)
    expect($$('[role="radio"]').map((r) => r.textContent)).toEqual(['Simple', 'Advanced'])
    await key($('[data-mode="simple"]')!, 'ArrowRight')
    expect(mode()).toBe('advanced')
    expect(document.activeElement).toBe($('[data-mode="advanced"]'))
    await key($('[data-mode="advanced"]')!, 'ArrowLeft')
    expect(mode()).toBe('simple')
    expect(slideNow()).toBe('Slide 1 of 3')
  })
})

describe('Simple lessons', () => {
  it('folds in all six Tour checks with the same concepts and presets', () => {
    expect(simpleLessons.map((l) => [l.tourStopId, l.concept, l.presetId])).toEqual(
      tourStops.map((s) => [s.id, s.lab, s.presetId]),
    )
    expect(simpleLessons[5]!.title).toBe('Put it together')
  })

  it('varies the correct-answer position and keeps each answer right', () => {
    expect(simpleLessons.map((l) => l.check.answer)).toEqual([0, 2, 1, 2, 0, 1])
    expect(new Set(simpleLessons.map((l) => l.check.answer)).size).toBe(3)
    expect(simpleLessons.map((l) => l.check.choices[l.check.answer])).toEqual([
      'Tokens, the pieces of text a model reads',
      'The oldest messages in the chat',
      'It compares short groups of letters',
      'A classroom illustration of where each card sits',
      'The most likely token is always picked',
      'A repeatable classroom simulation',
    ])
    const live = simpleLessons.flatMap((l) => (l.liveCheck ? [l.liveCheck.choices[l.liveCheck.answer]] : []))
    expect(live).toEqual(['The provider did not return attention information', 'Favor the most likely tokens', 'A live AI model'])
  })

  it('gives every lesson the full layout and hides Advanced-only detail', async () => {
    const expectNoAdvanced = () => {
      for (const hidden of [FIXTURE_VERSION, 'For your code', 'cosine', '3gram', 'drop-oldest-history', 'drop-from-start', 'Compare']) {
        expect(text()).not.toContain(hidden)
      }
      expect(text()).not.toMatch(/#\d/)
      expect($('textarea[placeholder="Second string"]')).toBeNull()
      expect($$('.simple-slide')).toHaveLength(1)
    }
    await mount()
    expect($$('.simple-progress button')).toHaveLength(6)
    for (const [i, l] of simpleLessons.entries()) {
      expect(heading()).toBe(l.title)
      expect(slideNow()).toBe('Slide 1 of 3')
      expect(text()).toContain(`Step ${i + 1} of 6`)
      expect(text()).toContain(l.explain)
      expect(text('.simple-model')).toContain(l.mentalModel)
      expect($('.simple-controls')).toBeNull()
      expect($('.simple-check')).toBeNull()
      expectNoAdvanced()

      await btn('Next →')
      expect(text()).toContain(l.tryThis)
      expect($('.simple-model')).toBeNull()
      expect($('.simple-controls')!.children.length).toBeGreaterThan(0)
      expect(text('.simple-result').length).toBeGreaterThan(0)
      expect($('.simple-result .simple-note')).not.toBeNull()
      expectNoAdvanced()

      await btn('Next →')
      expect($('.simple-result')).toBeNull()
      expect(text('.simple-check')).toContain(l.takeaway)
      expect(text('.simple-check')).toContain('See the full lab')
      expectNoAdvanced()

      await wrongAnswer(i)
      expect(text('.simple-check')).toContain('Not quite')
      expect($('.simple-advance')).toBeNull()
      await answer(i)
      expect(text('.simple-check')).toContain('Correct!')
      expect($$('.tour-q button').findIndex((b) => b.classList.contains('correct'))).toBe(l.check.answer)
      expect(text('.simple-count')).toContain(`${i + 1} of 6`)
      expect(document.activeElement).toBe($('.simple-advance'))
      if (i < 5) await btn(`Continue to ${simpleLessons[i + 1]!.title} →`)
    }
    await btn('Start over')
    expect(heading()).toBe('Tokens')
    expect(slideNow()).toBe('Slide 1 of 3')
  })

  it('computes results with the shared engine', async () => {
    await mount()
    await slide(2)
    await input('textarea', 'Hello there, classroom')
    expect(text('.simple-big')).toContain(`${tok.encode('Hello there, classroom').length} tokens`)
    await btn('Emoji')
    expect(text('.simple-tokens')).toContain('🌍')
    expect(text('.simple-tokens')).not.toContain('\\x')

    await lesson(1)
    const preset = windowPresets.find((p) => p.id === 'win-overflow')!
    expect($$('.simple-dropped')).toHaveLength(fitWindow(preset.messages, tok, preset).drops.length)
    await btn('From the top down')
    expect($('.simple-messages li')!.classList.contains('simple-dropped')).toBe(true)

    await lesson(2)
    expect($$('.simple-matches .picked')).toHaveLength(2)
    await input('input[type="range"]', '0')
    expect($$('.simple-matches .picked')).toHaveLength(0)
    await btn('Different words')
    expect(text()).toContain('Matching by spelling can miss the right note')

    await lesson(5)
    expect(text('.simple-reply')).toBe(runPreset('pipe-short', tok).outputText)
  })

  it('keeps the honesty labels accurate', async () => {
    await mount()
    await lesson(3)
    expect($('.simple-salience')).not.toBeNull()
    expect(text()).toContain('classroom illustration of position, not attention weights')
    await lesson(4)
    expect(text()).toContain("probabilities from PromptStepLab's teaching model, shaped by real sampling math")
    await input('input[type="range"]', '0')
    expect(text('.simple-bars .bar-row')).toContain('100%')
    expect(text('.simple-reply')).toBe('Request leave in the handbook portal.')
  })

  it('reorders cards with buttons, arrow keys, and drag', async () => {
    await mount()
    await lesson(3)
    const order = () => $$('[data-simple-card]').map((c) => c.dataset.simpleCard)
    expect(order()).toEqual(['chat', 'mem', 'q', 'rules'])
    await btn('Move Instructions up')
    expect(order()).toEqual(['chat', 'mem', 'rules', 'q'])
    await btn('Move Earlier reply down')
    expect(order()).toEqual(['mem', 'chat', 'rules', 'q'])
    await key($('[data-simple-card="mem"]')!, 'ArrowDown')
    expect(order()).toEqual(['chat', 'mem', 'rules', 'q'])
    expect(document.activeElement).toBe($('[data-simple-card="mem"]'))
    await key($('[data-simple-card="mem"]')!, 'ArrowUp')
    expect(order()).toEqual(['mem', 'chat', 'rules', 'q'])

    const first = $('[data-simple-card="mem"]')!
    first.setPointerCapture = () => undefined
    document.elementFromPoint = () => $('[data-simple-card="q"]')
    const pointer = (type: string) =>
      act(() => void first.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 })))
    pointer('pointerdown')
    pointer('pointermove')
    pointer('pointerup')
    await settle()
    expect(order()).toEqual(['chat', 'rules', 'q', 'mem'])
  })

  it('remembers each lesson for the session', async () => {
    await mount()
    await slide(2)
    await input('textarea', 'kept text')
    await lesson(1)
    await btn('Short chat')
    await openLesson(0)
    expect(value('textarea')).toBe('kept text')
    await openLesson(1)
    expect(activePreset()).toBe('Short chat')
  })
})

describe('slides', () => {
  it('moves with Next and Back, including across lessons', async () => {
    await mount()
    expect($<HTMLButtonElement>('.simple-footer button')!.disabled).toBe(true)
    await btn('Next →')
    expect(slideNow()).toBe('Slide 2 of 3')
    expect(document.activeElement).toBe($('h2'))
    await btn('Next →')
    expect(slideNow()).toBe('Slide 3 of 3')
    await btn('← Back')
    expect(slideNow()).toBe('Slide 2 of 3')
    await openLesson(1)
    await btn('← Back')
    expect(heading()).toBe('Tokens')
    expect(slideNow()).toBe('Slide 3 of 3')
  })

  it('shows a clickable indicator with the current step', async () => {
    await mount()
    const steps = () => $$('.simple-slides button')
    expect(steps().map((b) => b.textContent)).toEqual(['1. The idea', '2. Try it', '3. Wrap up'])
    for (const n of [3, 1, 2]) {
      await slide(n)
      expect(slideNow()).toBe(`Slide ${n} of 3`)
      expect(steps().map((b) => b.getAttribute('aria-current'))).toEqual([1, 2, 3].map((i) => (i === n ? 'step' : null)))
    }
  })

  it('navigates with arrow keys and advances only after a correct check', async () => {
    await mount()
    await key(document.body, 'ArrowRight')
    expect(slideNow()).toBe('Slide 2 of 3')
    await key($('h2')!, 'ArrowLeft')
    expect(slideNow()).toBe('Slide 1 of 3')
    await key($('h2')!, 'ArrowRight')
    await key($('h2')!, 'ArrowRight')
    expect(slideNow()).toBe('Slide 3 of 3')
    await key($('h2')!, 'ArrowRight')
    expect(heading()).toBe('Tokens')
    await answer(0)
    await key(document.activeElement!, 'ArrowRight')
    expect(heading()).toBe('Context window')
    expect(slideNow()).toBe('Slide 1 of 3')
    await toMode('advanced')
    await key(document.body, 'ArrowRight')
    await toMode('simple')
    expect(slideNow()).toBe('Slide 1 of 3')
  })

  it('leaves arrow keys to text inputs, sliders, and card controls', async () => {
    const expectKept = async (el: Element) => {
      for (const k of ['ArrowLeft', 'ArrowRight']) {
        const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
        act(() => void el.dispatchEvent(e))
        await settle()
        expect(e.defaultPrevented).toBe(false)
        expect(slideNow()).toBe('Slide 2 of 3')
      }
    }
    await mount()
    await slide(2)
    await expectKept($('textarea')!)
    await lesson(2)
    await expectKept($('input[type="range"]')!)
    await lesson(5)
    await expectKept($('textarea')!)
    await lesson(3)
    const card = $('[data-simple-card="mem"]')!
    await expectKept(card)
    await expectKept(card.querySelector('[data-dir="up"]')!)
    await key(card, 'ArrowUp')
    expect($('[data-simple-card]')!.dataset.simpleCard).toBe('mem')
    expect(slideNow()).toBe('Slide 2 of 3')
  })
})

describe('citations and header', () => {
  it('shows a complete citation on all six lessons', async () => {
    await mount()
    expect(simpleLessons).toHaveLength(6)
    expect(new Set(simpleLessons.map((l) => l.citation.url)).size).toBe(6)
    for (const [i, { citation: c }] of simpleLessons.entries()) {
      expect(c.authors.trim().length).toBeGreaterThan(3)
      expect(Number.isInteger(c.year) && c.year > 1990 && c.year <= 2026).toBe(true)
      expect(c.title.trim().length).toBeGreaterThan(5)
      expect(c.summary).toMatch(/^[A-Z].+\.$/)
      expect(c.summary.slice(0, -1)).not.toMatch(/[.!?]\s/)
      expect(new URL(c.url).protocol).toBe('https:')
      await openLesson(i)
      await slide(3)
      const card = $('.simple-cite')!
      expect(card.textContent).toContain(`${c.authors} (${c.year})`)
      expect(card.textContent).toContain(c.summary)
      expect(text('.simple-cite cite')).toBe(c.title)
      const link = $<HTMLAnchorElement>('.simple-cite a')!
      expect(link.getAttribute('href')).toBe(c.url)
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      expect($('.simple img, .simple iframe, .simple link')).toBeNull()
    }
  })

  it('pins the shared header and offsets content below it', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8')
    const top = css.match(/\.top \{([^}]*)\}/)![1]!
    expect(top).toMatch(/position: sticky;/)
    expect(top).toMatch(/top: 0;/)
    expect(top).toMatch(/z-index: \d+;/)
    expect(css).toMatch(/scroll-margin-top:/)
  })
})

describe('switching between Simple and Advanced', () => {
  it('carries prompt text and preset both ways', async () => {
    await mount()
    await slide(2)
    await btn('Code')
    await input('textarea', 'from simple')
    await slide(3)
    await btn('See the full lab')
    expect(mode()).toBe('advanced')
    expect(heading()).toBe('Tokenization')
    expect(activePreset()).toBe('Code snippet')
    expect(value('textarea')).toBe('from simple')
    await btn('URL')
    await input('textarea', 'from advanced')
    await toMode('simple')
    expect(heading()).toBe('Tokens')
    expect(slideNow()).toBe('Slide 3 of 3')
    await slide(2)
    expect(value('textarea')).toBe('from advanced')
  })

  it('keeps slide, inputs, and check state across lessons and mode switches', async () => {
    await mount()
    await lesson(5)
    await input('textarea', 'my pipeline question')
    await slide(3)
    await answer(5)
    await openLesson(1)
    await slide(3)
    await wrongAnswer(1)
    await toMode('advanced')
    expect(heading()).toBe('Context Windows')
    await toMode('simple')
    expect(heading()).toBe('Context window')
    expect(slideNow()).toBe('Slide 3 of 3')
    expect(text('.simple-check')).toContain('Not quite')
    await openLesson(5)
    expect(text('.simple-check')).toContain('Correct!')
    await btn('See the full lab')
    expect(value('textarea')).toBe('my pipeline question')
    await toMode('simple')
    expect(heading()).toBe('Put it together')
    expect(text('.simple-check')).toContain('Correct!')
    expect(text('.simple-count')).toContain('1 of 6')
    await slide(2)
    expect(value('textarea')).toBe('my pipeline question')
  })

  it('carries seed and temperature both ways', async () => {
    await mount()
    await lesson(4)
    await input('input[type="range"]', '0.5')
    await btn('Try another roll')
    await toMode('advanced')
    expect(heading()).toBe('Sampling')
    const fields = () => $$('.row-controls input') as HTMLInputElement[]
    expect(fields()[0]!.value).toBe('0.5')
    expect(fields()[3]!.value).toBe('43')
    await btn('New seed')
    await input('.row-controls input', '1.2')
    await toMode('simple')
    expect(text()).toContain('Roll number (seed): 44')
    expect(value('input[type="range"]')).toBe('1.2')
  })

  it('carries window, memory, order, and pipeline inputs', async () => {
    await mount()
    await lesson(1)
    await btn('Notes first')
    await toMode('advanced')
    expect(heading()).toBe('Context Windows')
    expect(value('select')).toBe('drop-memory-first')

    await btn('Memory Retrieval')
    await btn('Distractors')
    await input('input[type="number"]', '4')
    await toMode('simple')
    expect(heading()).toBe('Memory')
    expect(value('input[type="range"]')).toBe('4')

    await lesson(3)
    await btn('Move Instructions up')
    await toMode('advanced')
    expect($$('[data-card-id]').map((c) => c.dataset.cardId)).toEqual(['chat', 'mem', 'rules', 'q'])

    await btn('Pipeline')
    await btn('Forgot the handbook')
    await input('textarea', 'pipeline text')
    await toMode('simple')
    expect(heading()).toBe('Put it together')
    expect(activePreset()).toBe('Needs a note')
    expect(value('textarea')).toBe('pipeline text')
  })

  it('keeps Advanced per-lab resets and the original Tour', async () => {
    await mount()
    await slide(2)
    await input('textarea', 'handed off')
    await toMode('advanced')
    await btn('Sampling')
    await btn('Tokenization')
    expect(value('textarea')).not.toBe('handed off')
    await btn('Tour')
    expect(heading()).toBe('Tour · stop 1 of 6: Tokens')
    expect(text('.tour-q')).toContain(tourStops[0]!.question)
    await btn('Next')
    await toMode('simple')
    expect(heading()).toBe('Context window')
  })
})

describe('Simple Live mode', () => {
  const toggle = () => $<HTMLInputElement>('.simple-live-toggle input')
  const ask = () => btn('Ask the live model')

  async function startLive() {
    liveAvailable = true
    await mount()
    expect(toggle()!.checked).toBe(false)
    expect(badge()).toBe('Simulation')
    await click(toggle())
    expect(badge()).toBe('Live API')
  }

  it('hides the toggle when Live is unavailable', async () => {
    await mount()
    expect(toggle()).toBeNull()
    expect(text()).not.toContain('Live mode')
  })

  it('shares the Live session across modes and hides compare in Simple', async () => {
    await startLive()
    expect(text()).not.toContain('Compare')
    await lesson(4)
    await toMode('advanced')
    expect($<HTMLInputElement>('.live-bar input')!.checked).toBe(true)
    await click($$('.live-bar input')[1])
    expect($('.split')).not.toBeNull()
    await toMode('simple')
    expect(badge()).toBe('Live API')
    expect($('.split')).toBeNull()
    expect(text()).not.toContain('Simulated reply')
    await click(toggle())
    await toMode('advanced')
    expect(badge()).toBe('Simulation')
  })

  it('labels local tokens, app-side drops, local retrieval, and missing attention', async () => {
    await startLive()
    await slide(2)
    expect(text()).toContain('estimate made in your browser with the cl100k_base tokenizer')
    await ask()
    expect(text('.simple-reply .badge')).toBe('Live')
    expect(text()).toContain('Provider usage: 24 tokens in, 8 out, 32 total.')
    await lesson(1)
    expect(text('.simple-dropped .reason')).toContain('Removed on the app side')
    await lesson(2)
    expect(text()).toContain('Local retrieval')
    await lesson(3)
    expect($('.simple-salience')).toBeNull()
    expect(text()).toContain('Attention was not returned')
    await lesson(5)
    for (const label of ['local estimate', 'local retrieval', 'app side', 'Attention was not returned']) {
      expect(text()).toContain(label)
    }
    await slide(3)
    expect(text()).toContain('In Live mode, where does the reply come from?')
    await btn('A live AI model')
    expect(text('.simple-check')).toContain('Correct!')
  })

  it('charts only provider logprobs and forwards supported sampling settings', async () => {
    await startLive()
    await lesson(4)
    expect($('.bars')).toBeNull()
    expect($<HTMLInputElement>('input[type="number"]')!.disabled).toBe(true)
    expect(text('#simple-topk-why')).toContain('does not support it')
    expect(text()).toContain('does not guarantee the same reply')
    await ask()
    expect(sent[0]).toMatchObject({ temperature: 1.6, top_p: 0.95, seed: 42 })
    expect(sent[0]).not.toHaveProperty('top_k')
    expect(text('.bars')).toContain('Hello')
    await btn('Next →')
    await btn('← Back')
    expect(text('.simple-reply')).toContain(LIVE_TEXT)
    expect(sent).toHaveLength(1)
    reply = 'nologprobs'
    await ask()
    expect(text('.simple-reply')).toContain(LIVE_TEXT)
    expect($('.bars')).toBeNull()
    expect(text()).toContain('the chart is hidden')
  })

  it('shows provider errors without Simulation output', async () => {
    await startLive()
    await lesson(5)
    reply = 'error'
    await ask()
    expect(text('[role="alert"]')).toBe('Live error: mock provider failed')
    expect(text()).not.toContain(runPreset('pipe-short', tok).outputText)
    expect($('.bars')).toBeNull()
  })
})
