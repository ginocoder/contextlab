/** @vitest-environment jsdom */
import { render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/ui/App'

const LIVE_TEXT = 'LIVE_ONLY_PROVIDER_REPLY'
const SIM_MARKERS = [
  'Top teaching probabilities',
  'Order A teaching bars',
  'Current order teaching bars',
  'Simulated internals',
  'teaching probabilities from a classroom table',
]

type CompleteMode = 'logprobs' | 'nologprobs' | 'error'

let completeMode: CompleteMode = 'logprobs'
let host: HTMLDivElement

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function installFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/api/live/status')) {
        return jsonResponse({
          liveAvailable: true,
          model: 'mock-classroom',
          sampling: { temperature: true, topP: true, topK: false, seed: true, seedRepeatable: false },
        })
      }
      if (url.includes('/api/live/complete')) {
        if (completeMode === 'error') {
          return jsonResponse({ error: 'mock provider failed' }, 502)
        }
        return jsonResponse({
          label: 'Live',
          text: LIVE_TEXT,
          model: 'mock-classroom',
          usage: { prompt_tokens: 24, completion_tokens: 8, total_tokens: 32 },
          logprobs:
            completeMode === 'nologprobs'
              ? null
              : [
                  {
                    token: 'LIVE',
                    logprob: -0.2,
                    top: [
                      { token: 'LIVE', logprob: -0.2 },
                      { token: 'SIM', logprob: -1.6 },
                    ],
                  },
                ],
        })
      }
      throw new Error(`Unexpected fetch ${url} ${init?.method ?? 'GET'}`)
    }),
  )
}

async function waitFor(check: () => boolean, label: string, timeout = 5000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`Timed out waiting for ${label}. UI: ${(document.body.textContent || '').slice(0, 500)}`)
}

function text() {
  return document.body.textContent || ''
}

function clickButton(label: string) {
  const button = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === label)
  if (!button) throw new Error(`Missing button ${label}`)
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}

function liveToggle() {
  return document.querySelector('.live-bar input') as HTMLInputElement
}

function compareToggle() {
  return document.querySelectorAll('.live-bar input')[1] as HTMLInputElement
}

async function mountApp() {
  window.history.replaceState(null, '', '/?mode=advanced')
  host = document.createElement('div')
  document.body.appendChild(host)
  render(<App />, host)
  await waitFor(() => Boolean(document.querySelector('h2')), 'app ready')
  await waitFor(() => liveToggle() != null && !liveToggle().disabled, 'live available')
}

async function enableLive() {
  liveToggle().click()
  await waitFor(() => document.querySelector('.badge')?.textContent === 'Live API', 'Live API badge')
}

async function openLab(label: string) {
  const heading = label === 'Pipeline' ? 'Full Pipeline' : label
  clickButton(label)
  await waitFor(() => document.querySelector('h2')?.textContent === heading, `lab ${label}`)
}

beforeEach(() => {
  completeMode = 'logprobs'
  installFetch()
})

afterEach(() => {
  render(null, host)
  host.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('phase 4 missing-internals contract', () => {
  it('defaults Live off and has no API key field', async () => {
    await mountApp()
    expect(document.querySelector('.badge')?.textContent).toBe('Simulation')
    expect(liveToggle().checked).toBe(false)
    expect(liveToggle().disabled).toBe(false)
    expect(text()).toMatch(/Simulation stays the default and needs no key/)
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(text().toLowerCase()).not.toMatch(/api key|enter your key|paste.*key/)
    expect([...document.querySelectorAll('input')].some((input) => /key/i.test(input.getAttribute('placeholder') || ''))).toBe(
      false,
    )
  })

  it('labels Live output Live and keeps a provider error explicit with no Simulation text', async () => {
    await mountApp()
    await enableLive()
    await openLab('Sampling')
    clickButton('Run Live')
    await waitFor(() => text().includes(LIVE_TEXT), 'live sampling text')
    expect([...document.querySelectorAll('.badge.live')].some((el) => el.textContent === 'Live')).toBe(true)
    expect(text()).toContain(LIVE_TEXT)
    expect(text()).not.toContain('Top teaching probabilities')
    for (const marker of SIM_MARKERS) expect(text()).not.toContain(marker)

    completeMode = 'error'
    clickButton('Run Live')
    await waitFor(() => text().includes('Live error:'), 'explicit live error')
    expect(text()).toContain('Live error: mock provider failed')
    expect(text()).not.toContain(LIVE_TEXT)
    for (const marker of SIM_MARKERS) expect(text()).not.toContain(marker)
  })

  it('labels tokenization as local cl100k_base and shows provider usage when returned', async () => {
    await mountApp()
    await enableLive()
    expect(text()).toMatch(/Tokenizer: cl100k_base \(local\)/)
    await openLab('Tokenization')
    expect(text()).toMatch(/Tokenization is local cl100k_base/)
    expect(text()).toMatch(/Provider usage is shown when the API returns it/)
    await openLab('Sampling')
    clickButton('Run Live')
    await waitFor(() => text().includes('Provider usage · prompt 24'), 'provider usage')
    expect(text()).toMatch(/Provider usage · prompt 24 · completion 8 · total 32/)
    await openLab('Pipeline')
    expect(text()).toMatch(/Tokens · local cl100k_base/)
  })

  it('labels window drops as app-side', async () => {
    await mountApp()
    await enableLive()
    await openLab('Context Windows')
    clickButton('Too much history')
    await waitFor(() => text().includes('Dropped · app-side'), 'app-side window drop')
    expect(text()).toMatch(/Window drops are app-side/)
    await openLab('Pipeline')
    clickButton('Too much history')
    await waitFor(() => text().includes('app-side'), 'pipeline app-side drops')
    expect(text()).toMatch(/Window check · app-side/)
  })

  it('labels retrieval scores as local retrieval', async () => {
    await mountApp()
    await enableLive()
    await openLab('Memory Retrieval')
    expect(text()).toMatch(/Scores · local retrieval scorer · local/)
    expect(text()).toMatch(/Retrieval is local/)
    await openLab('Pipeline')
    clickButton('Forgot the handbook')
    await waitFor(() => text().includes('local retrieval'), 'pipeline local retrieval')
    expect(text()).toMatch(/Memory chunks · local retrieval/)
  })

  it('hides the salience strip in Live mode and states that attention was not returned', async () => {
    await mountApp()
    await openLab('Prompt Ordering')
    expect(text()).toContain('Salience strip')
    expect(document.querySelector('.salience')).not.toBeNull()
    await enableLive()
    await waitFor(() => text().includes('Attention was not returned'), 'attention missing')
    expect(document.querySelector('.salience')).toBeNull()
    expect(text()).not.toContain('Salience strip')
    expect(text()).toMatch(/attention was not returned/i)
  })

  it('charts provider logprobs only when returned and never shows Simulation probabilities under Live', async () => {
    await mountApp()
    await enableLive()
    await openLab('Sampling')
    clickButton('Run Live')
    await waitFor(() => [...document.querySelectorAll('h3')].some((el) => el.textContent === 'Provider logprobs'), 'logprob chart')
    expect(document.querySelectorAll('.bars').length).toBeGreaterThan(0)
    expect(text()).not.toContain('Top teaching probabilities')

    completeMode = 'nologprobs'
    clickButton('Run Live')
    await waitFor(() => text().includes('probability chart is hidden'), 'hidden chart')
    expect(text()).toContain(LIVE_TEXT)
    expect([...document.querySelectorAll('h3')].some((el) => el.textContent === 'Provider logprobs')).toBe(false)
    expect(document.querySelectorAll('.bars').length).toBe(0)
    for (const marker of SIM_MARKERS) expect(text()).not.toContain(marker)
  })

  it('disables unsupported top_k with a reason and notes seed repeatability is not guaranteed', async () => {
    await mountApp()
    await enableLive()
    await openLab('Sampling')
    const topK = [...document.querySelectorAll('label')].find((label) => label.textContent?.includes('Top-k'))?.querySelector('input')
    expect(topK?.disabled).toBe(true)
    expect(text()).toMatch(/Top-k is disabled because this provider API does not accept top-k/)
    expect(text()).toMatch(/Provider seed repeatability is not guaranteed/)
  })

  it('keeps Simulation and Live in separate compare columns', async () => {
    await mountApp()
    await enableLive()
    compareToggle().click()
    await waitFor(() => compareToggle().checked, 'compare on')
    await openLab('Sampling')
    await waitFor(() => text().includes('Top teaching probabilities') && text().includes('Run Live'), 'sampling compare')
    const headings = [...document.querySelectorAll('.split h3')].map((el) => el.textContent)
    expect(headings).toContain('Simulation')
    expect(headings).toContain('Live API')
    const columns = [...document.querySelectorAll('.split > div')]
    expect(columns.length).toBeGreaterThanOrEqual(2)
    expect(columns[0]?.textContent).toContain('Simulation')
    expect(columns[0]?.textContent).toContain('Top teaching probabilities')
    expect(columns[1]?.textContent).toContain('Live API')
    expect(columns[1]?.textContent).not.toContain('Top teaching probabilities')
    await openLab('Pipeline')
    const pipelineHeads = [...document.querySelectorAll('.split > div > h3')].map((el) => el.textContent)
    expect(pipelineHeads[0]).toBe('Simulation')
    expect(pipelineHeads[1]).toBe('Live API')
    expect(document.querySelectorAll('.split > div')[0]?.textContent).toContain('Simulated internals')
    expect(document.querySelectorAll('.split > div')[1]?.textContent).not.toContain('Simulated internals')
  })
})
