// Headless browser smoke test. Starts and stops its own loopback servers on free ports.
// Usage: npm run smoke   (optional: PROMPTSTEPLAB_CHROME_PATH=/path/to/chrome)
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { buildProduction } from './check-bundle.mjs'
import { createLiveServer } from '../server/index.mjs'
import { createMockProvider } from '../server/mock-provider.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const HOST = '127.0.0.1'
const TIMEOUT = 5000
// Frozen goldens from tests/frozen-goldens.ts.
const SIM_SHORT = 'A token is a text chunk.'
const SIM_HOT = ' leave leave tomorrow handbook handbook portal.'
// Distinct from every Simulation reply, so a fallback cannot pass.
const LIVE_REPLY = 'Mock provider smoke reply.'
const FAKE_KEY = 'smoke-fake-key'

const started = Date.now()
const cleanups = []
const pass = (message) => console.log(`PASS ${message}`)

async function launchBrowser() {
  // Only loopback resolves, so the browser cannot reach the external network.
  const args = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-background-networking', '--no-first-run']
  const override = process.env.PROMPTSTEPLAB_CHROME_PATH
  if (override) return { browser: await chromium.launch({ executablePath: override, args }), name: override }
  const attempts = []
  if (existsSync(chromium.executablePath())) attempts.push({ name: 'Playwright Chromium', options: {} })
  attempts.push({ name: 'system Google Chrome', options: { channel: 'chrome' } })
  for (const path of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']) {
    if (existsSync(path)) attempts.push({ name: path, options: { executablePath: path } })
  }
  const failures = []
  for (const attempt of attempts) {
    try {
      return { browser: await chromium.launch({ ...attempt.options, args }), name: attempt.name }
    } catch (err) {
      failures.push(`${attempt.name}: ${String(err.message).split('\n')[0]}`)
    }
  }
  throw new Error(
    `No headless browser could start. Run "npx playwright install chromium" or set PROMPTSTEPLAB_CHROME_PATH.\n${failures.join('\n')}`,
  )
}

async function startStatic(outDir) {
  const server = await preview({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    build: { outDir },
    preview: { host: HOST, port: 0, strictPort: true },
  })
  cleanups.push(() => server.close())
  return `http://${HOST}:${server.httpServer.address().port}`
}

async function startLive(cwd) {
  const mockOptions = { mode: 'logprobs', replyText: LIVE_REPLY }
  const mock = createMockProvider(mockOptions)
  const { baseUrl } = await mock.listen(0)
  cleanups.push(() => {
    mock.server.closeAllConnections()
    return mock.close()
  })
  const logs = []
  // cwd is an empty temp dir and env is explicit, so a developer's .env or real key is never used.
  const { server } = createLiveServer({
    cwd,
    env: {
      PROMPTSTEPLAB_PROVIDER_API_KEY: FAKE_KEY,
      PROMPTSTEPLAB_PROVIDER_BASE_URL: baseUrl,
      PROMPTSTEPLAB_PROVIDER_MODEL: 'mock-classroom',
      PROMPTSTEPLAB_ALLOW_LOOPBACK_PROVIDER: '1',
    },
    log: (line) => logs.push(line),
  })
  await new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(0, HOST, done)
  })
  cleanups.push(
    () =>
      new Promise((done) => {
        server.close(done)
        server.closeAllConnections()
      }),
  )
  return { origin: `http://${HOST}:${server.address().port}`, mock, mockOptions, logs }
}

async function openPage(browser, origin, path = '/?mode=advanced', heading = 'Tokenization') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(TIMEOUT)
  const errors = []
  const external = []
  context.on('request', (req) => {
    const url = req.url()
    if (!url.startsWith(`${origin}/`) && !url.startsWith('data:')) external.push(url)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  const probed = page.waitForResponse((res) => res.url().endsWith('/api/live/status'))
  await page.goto(`${origin}${path}`)
  await probed
  await page.locator('h2', { hasText: heading }).waitFor()
  return { context, page, errors, external }
}

const nav = (page, name) => page.locator('nav.nav').getByRole('button', { name, exact: true }).click()
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const badge = (page) => page.locator('header .badge').textContent()
const stage = (page, title) => page.locator('.stage', { has: page.locator('h3', { hasText: title }) })
const bodyText = (page) => page.locator('body').innerText()

const modeRadio = (page, name) => page.getByRole('radiogroup', { name: 'View mode' }).getByRole('radio', { name })
const lessonHeading = (page, name) => page.getByRole('heading', { level: 2, name, exact: true }).waitFor()
const openLesson = (page, name) => page.getByRole('navigation', { name: 'Lessons' }).getByRole('button', { name }).click()

const expectSlide = (page, n) => page.locator('.simple-slide-count', { hasText: `Slide ${n} of 3` }).waitFor()
const goSlide = async (page, n) => {
  await page.locator('.simple-slides button').nth(n - 1).click()
  await expectSlide(page, n)
}

async function assertPinnedHeader(page, label) {
  const original = page.viewportSize()
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 500 })
    const m = await page.evaluate(() => {
      window.scrollTo(0, 400)
      const header = document.querySelector('header.top')
      const box = header.getBoundingClientRect()
      const visible = ['.brand', '.badge', '[role="radiogroup"]'].every((sel) => {
        const el = header.querySelector(sel)
        const r = el.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      })
      const h2 = document.querySelector('h2')
      const result = {
        scrolled: scrollY,
        top: box.top,
        height: box.height,
        visible,
        margin: parseFloat(getComputedStyle(h2).scrollMarginTop),
        overflow: document.documentElement.scrollWidth - innerWidth,
      }
      h2.scrollIntoView({ block: 'start' })
      result.clear = h2.getBoundingClientRect().top >= box.bottom
      window.scrollTo(0, 0)
      return result
    })
    const where = `${label} at ${width}px: ${JSON.stringify(m)}`
    assert.ok(m.scrolled > 100, where)
    assert.equal(m.top, 0, where)
    assert.ok(m.visible, where)
    assert.ok(m.height <= (width === 390 ? 140 : 80), where)
    assert.ok(m.margin >= m.height && m.clear, where)
    assert.ok(m.overflow <= 0, where)
  }
  await page.setViewportSize(original)
}

async function smokeSimple(browser, origin) {
  const { context, page, errors, external } = await openPage(browser, origin, '/', 'Tokens')
  assert.equal(await modeRadio(page, 'Simple').getAttribute('aria-checked'), 'true')
  assert.equal(await page.locator('.simple-progress button').count(), 6)
  assert.equal(await page.getByLabel('Live mode').count(), 0)
  pass('simple: / lands in Simple with six steps and no Live toggle')

  await expectSlide(page, 1)
  await page.locator('.simple-model').waitFor()
  assert.equal(await page.locator('textarea').isVisible(), false)
  await button(page, 'Next →').click()
  await expectSlide(page, 2)
  await button(page, '← Back').click()
  await expectSlide(page, 1)
  await page.keyboard.press('ArrowRight')
  await expectSlide(page, 2)
  await page.getByLabel('Your text').fill('Smoke test sentence')
  await page.locator('.simple-tokens', { hasText: 'Smoke' }).waitFor()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await expectSlide(page, 2)
  await goSlide(page, 3)
  assert.equal(await page.locator('.simple-cite a').getAttribute('target'), '_blank')
  pass('simple: slides move with Next, Back, arrow keys, and the indicator; typing keeps its arrow keys')

  await button(page, 'Tokens, the pieces of text a model reads').click()
  await page.getByText('1 of 6 lessons completed').waitFor()
  await page.getByRole('button', { name: /Continue to Context window/ }).click()
  await lessonHeading(page, 'Context window')
  await expectSlide(page, 1)
  pass('simple: completed the first lesson and moved on')

  await openLesson(page, 'Prompt order')
  await goSlide(page, 2)
  const cards = page.locator('[data-simple-card]')
  const order = () => cards.evaluateAll((els) => els.map((el) => el.dataset.simpleCard).join(','))
  assert.equal(await order(), 'chat,mem,q,rules')
  await cards.first().focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.querySelector('[data-simple-card]')?.dataset.simpleCard === 'mem')
  await page.keyboard.press('ArrowRight')
  await expectSlide(page, 2)
  await cards.nth(3).scrollIntoViewIfNeeded()
  const from = await cards.nth(0).boundingBox()
  const to = await cards.nth(2).boundingBox()
  await page.mouse.move(from.x + 20, from.y + from.height - 8)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 5 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelectorAll('[data-simple-card]')[2]?.dataset.simpleCard === 'mem')
  pass('simple: Prompt order cards move by keyboard and drag')

  await openLesson(page, 'Put it together')
  await page.getByText('Step 6 of 6').waitFor()
  await goSlide(page, 2)
  assert.equal(await page.locator('.simple-reply').textContent(), SIM_SHORT)
  await assertPinnedHeader(page, 'Simple header')
  await goSlide(page, 3)
  await button(page, 'A repeatable classroom simulation').click()
  await page.getByText('2 of 6 lessons completed').waitFor()
  pass('simple: completed step 6 "Put it together"')
  await goSlide(page, 2)

  await button(page, 'Needs a note').click()
  await page.getByLabel('Your question').fill('Where is the handbook?')
  await goSlide(page, 3)
  await button(page, 'See the full lab').click()
  await lessonHeading(page, 'Full Pipeline')
  await assertPinnedHeader(page, 'Advanced header')
  pass('header: stays pinned, compact, and clear of content at 1280px and 390px in both modes')
  assert.equal(await page.locator('textarea').inputValue(), 'Where is the handbook?')
  await page.locator('textarea').fill('Edited in Advanced')
  // Pipeline simulation debounces Text in, and the lab reports inputs after paint.
  await stage(page, '1. Text in').getByText('Edited in Advanced').waitFor()
  await modeRadio(page, 'Advanced').focus()
  await page.keyboard.press('ArrowLeft')
  await lessonHeading(page, 'Put it together')
  const ring = await modeRadio(page, 'Simple').evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle)
  assert.equal(ring, 'solid')
  await expectSlide(page, 3)
  await page.locator('.tour-q button.correct').waitFor()
  await goSlide(page, 2)
  assert.equal(await page.getByLabel('Your question').inputValue(), 'Edited in Advanced')
  assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), { 'promptsteplab.mode': 'simple' })
  pass('simple: switching to Advanced and back keeps the lesson and its inputs')

  assert.deepEqual(errors, [], 'console or page errors')
  assert.deepEqual(external, [], 'external requests')
  pass('simple: 0 console/page errors, 0 external requests')
  await context.close()
}

async function smokeSimpleLive(browser, { origin, mockOptions }) {
  mockOptions.mode = 'nologprobs'
  const { context, page, errors, external } = await openPage(browser, origin, '/', 'Tokens')
  await page.getByLabel('Live mode').waitFor()
  assert.equal(await page.getByLabel('Live mode').isChecked(), false)
  await page.getByLabel('Live mode').check()
  await page.locator('header .badge', { hasText: 'Live API' }).waitFor()
  await openLesson(page, 'Put it together')
  await goSlide(page, 2)
  await assertPinnedHeader(page, 'Simple Live header')
  await button(page, 'Ask the live model').click()
  await page.locator('.simple-reply', { hasText: LIVE_REPLY }).waitFor()
  await page.getByText('so the chart is hidden').waitFor()
  assert.equal(await page.locator('.bars').count(), 0)
  assert.ok(!(await bodyText(page)).includes(SIM_SHORT))
  assert.deepEqual(errors, [], 'console or page errors')
  assert.deepEqual(external, [], 'external requests')
  pass('simple live: toggle starts off, Live reply renders, missing chart stays hidden')
  await context.close()
}

async function smokeSimulation(browser, origin) {
  const { context, page, errors, external } = await openPage(browser, origin)
  await page.getByText('Simulation needs no key').waitFor()
  assert.equal(await badge(page), 'Simulation')
  assert.equal(await page.getByLabel('Live mode').isDisabled(), true)
  assert.equal(await page.locator('input[type="password"]').count(), 0)
  pass('simulation: app loads, badge is Simulation, Live is unavailable')

  const readPipeline = async (preset) => {
    await nav(page, 'Pipeline')
    await button(page, preset).click()
    await page.locator(`.presets button[aria-pressed="true"]`, { hasText: preset }).waitFor()
    return {
      out: await stage(page, 'Text out').locator('strong').textContent(),
      tape: await stage(page, 'Sample loop').locator('.tape').textContent(),
    }
  }
  assert.equal((await readPipeline('Short ask')).out, SIM_SHORT)
  const first = await readPipeline('Hot sampler')
  assert.equal(first.out, SIM_HOT)
  await page.reload()
  assert.deepEqual(await readPipeline('Hot sampler'), first)
  pass(`simulation: Pipeline "Hot sampler" replays identically after reload ("${first.out.trim()}")`)

  await nav(page, 'Sampling')
  await page.getByText('Top teaching probabilities').waitFor()
  assert.equal(await page.locator('.tape').textContent(), '—')
  await button(page, 'Step').click()
  await page.waitForFunction(() => document.querySelector('.tape')?.textContent !== '—')
  await button(page, 'Run').click()
  await page.getByText('Request leave in the handbook portal.', { exact: true }).waitFor()
  pass('simulation: Sampling lab steps and runs')

  await nav(page, 'Tour')
  await page.getByRole('heading', { name: /Tour · stop 1 of 6/ }).waitFor()
  await button(page, 'cl100k_base tokens').click()
  await page.getByText('Correct.', { exact: true }).waitFor()
  await button(page, 'Next').click()
  await page.getByRole('heading', { name: /Tour · stop 2 of 6: Window check/ }).waitFor()
  await page.locator('.msg.dropped').first().waitFor()
  await button(page, 'Back').click()
  await page.getByRole('heading', { name: /Tour · stop 1 of 6/ }).waitFor()
  pass('simulation: Tour answers a check and moves forward and back')

  assert.deepEqual(errors, [], 'console or page errors')
  assert.deepEqual(external, [], 'external requests')
  pass('simulation: 0 console/page errors, 0 external requests')
  await context.close()
}

async function assertNoSimulation(page) {
  const text = await bodyText(page)
  for (const marker of [SIM_SHORT, 'Top teaching probabilities', 'Order A teaching bars', 'Current order teaching bars', 'Simulated internals', 'Live detokenization', 'scripted-reply']) {
    assert.ok(!text.includes(marker), `Simulation content "${marker}" shown in Live mode`)
  }
  assert.equal(await page.locator('.tape').count(), 0)
  assert.equal(await badge(page), 'Live API')
}

async function smokeLive(browser, { origin, mock, mockOptions, logs }) {
  const { context, page, errors, external } = await openPage(browser, origin)
  await page.getByText('Live is available on this origin').waitFor()
  assert.equal(await badge(page), 'Simulation')
  assert.equal(await page.getByLabel('Live mode').isChecked(), false)
  await page.getByLabel('Live mode').check()
  await page.locator('header .badge', { hasText: 'Live API' }).waitFor()
  pass('live: defaults off, then the badge switches to Live API')

  const runLive = () => button(page, 'Run Live').click()
  const liveOut = page.locator('p', { has: page.locator('.badge.live', { hasText: /^Live$/ }) })

  await nav(page, 'Pipeline')
  await stage(page, 'Tokens · local cl100k_base').waitFor()
  await stage(page, 'Window check · app-side').waitFor()
  await stage(page, 'Memory chunks · local retrieval').waitFor()
  assert.equal(await page.locator('.bars').count(), 0)
  await assertNoSimulation(page)
  await runLive()
  await liveOut.getByText(LIVE_REPLY).waitFor()
  await page.getByText('Provider usage · prompt 24 · completion 8 · total 32').waitFor()
  await page.getByRole('heading', { name: 'Provider logprobs' }).waitFor()
  assert.ok((await page.locator('.bars').count()) > 0)
  await assertNoSimulation(page)
  assert.equal(mock.requests.length, 1)
  assert.equal(mock.requests[0].hasAuth, true)
  pass('live: Pipeline shows local/app-side labels, Live output, usage, and provider logprobs')

  mockOptions.mode = 'nologprobs'
  await nav(page, 'Sampling')
  assert.equal(await page.getByLabel('Top-k').isDisabled(), true)
  await page.getByText('Top-k is disabled because').waitFor()
  await page.getByText('Provider seed repeatability is not guaranteed.').first().waitFor()
  await runLive()
  await liveOut.getByText(LIVE_REPLY).waitFor()
  await page.getByText('the probability chart is hidden').waitFor()
  assert.equal(await page.locator('.bars').count(), 0)
  await assertNoSimulation(page)
  pass('live: Sampling disables top-k and hides the chart without logprobs')

  await nav(page, 'Prompt Ordering')
  await page.getByText('Attention was not returned').first().waitFor()
  assert.equal(await page.locator('.salience').count(), 0)
  assert.equal(await page.locator('.bars').count(), 0)
  await assertNoSimulation(page)
  pass('live: Ordering hides the salience strip and says attention was not returned')

  await page.getByLabel('Compare Simulation and Live').check()
  await nav(page, 'Pipeline')
  const columns = page.locator('.split > div')
  assert.equal(await columns.nth(0).locator('h3').first().textContent(), 'Simulation')
  assert.equal(await columns.nth(1).locator('h3').first().textContent(), 'Live API')
  assert.ok((await columns.nth(0).innerText()).includes(SIM_SHORT))
  assert.ok(!(await columns.nth(1).innerText()).includes(SIM_SHORT))
  await page.getByLabel('Compare Simulation and Live').uncheck()
  pass('live: compare keeps Simulation and Live in separate columns')

  assert.deepEqual(errors, [], 'console or page errors')

  mockOptions.mode = 'error'
  await runLive()
  await page.getByRole('alert').getByText('Live error: mock provider failed').waitFor()
  assert.equal(await liveOut.count(), 0)
  assert.equal(await page.locator('.bars').count(), 0)
  await assertNoSimulation(page)
  // Chrome logs the deliberate 502 as a failed resource; nothing else is allowed.
  assert.deepEqual(errors.filter((e) => !/console: Failed to load resource.*502/.test(e)), [])
  assert.deepEqual(external, [], 'external requests')
  pass('live: provider error stays an explicit Live error with no Simulation fallback')

  const logText = logs.join('\n')
  assert.ok(logs.length > 0)
  assert.ok(!logText.includes(FAKE_KEY) && !/authorization|bearer/i.test(logText) && !logText.includes('What is a token?'))
  pass('live: server logs hold no key, auth header, or prompt')
  await context.close()
}

let failed = false
try {
  const { browser, name } = await launchBrowser()
  cleanups.push(() => browser.close())
  console.log(`Browser: ${name} ${browser.version()}`)

  // server/index.mjs serves dist/ from the repo root, so rebuild it in production mode.
  const dist = buildProduction({ rootBase: true })
  const emptyDir = mkdtempSync(join(tmpdir(), 'promptsteplab-smoke-'))
  cleanups.push(() => rmSync(emptyDir, { recursive: true, force: true }))

  const staticOrigin = await startStatic(dist)
  console.log(`Static preview: ${staticOrigin}`)
  await smokeSimple(browser, staticOrigin)
  await smokeSimulation(browser, staticOrigin)

  const live = await startLive(emptyDir)
  console.log(`Live server: ${live.origin}`)
  await smokeLive(browser, live)
  await smokeSimpleLive(browser, live)
} catch (err) {
  failed = true
  console.error(`FAIL ${err?.stack || err}`)
} finally {
  for (const cleanup of cleanups.reverse()) {
    try {
      await cleanup()
    } catch (err) {
      failed = true
      console.error(`FAIL cleanup: ${err?.message || err}`)
    }
  }
}
console.log(`Smoke test ${failed ? 'FAILED' : 'PASSED'} in ${((Date.now() - started) / 1000).toFixed(1)}s`)
process.exit(failed ? 1 : 0)
