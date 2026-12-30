// Headless browser smoke test. Starts and stops its own loopback servers on free ports.
// Usage: npm run smoke   (optional: CONTEXTLAB_CHROME_PATH=/path/to/chrome)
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
  const override = process.env.CONTEXTLAB_CHROME_PATH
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
    `No headless browser could start. Run "npx playwright install chromium" or set CONTEXTLAB_CHROME_PATH.\n${failures.join('\n')}`,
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
      CONTEXTLAB_PROVIDER_API_KEY: FAKE_KEY,
      CONTEXTLAB_PROVIDER_BASE_URL: baseUrl,
      CONTEXTLAB_PROVIDER_MODEL: 'mock-classroom',
      CONTEXTLAB_ALLOW_LOOPBACK_PROVIDER: '1',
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

async function openPage(browser, origin) {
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
  await page.goto(`${origin}/`)
  await probed
  await page.locator('h2', { hasText: 'Tokenization' }).waitFor()
  return { context, page, errors, external }
}

const nav = (page, name) => page.locator('nav.nav').getByRole('button', { name, exact: true }).click()
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const badge = (page) => page.locator('header .badge').textContent()
const stage = (page, title) => page.locator('.stage', { has: page.locator('h3', { hasText: title }) })
const bodyText = (page) => page.locator('body').innerText()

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
  const emptyDir = mkdtempSync(join(tmpdir(), 'contextlab-smoke-'))
  cleanups.push(() => rmSync(emptyDir, { recursive: true, force: true }))

  const staticOrigin = await startStatic(dist)
  console.log(`Static preview: ${staticOrigin}`)
  await smokeSimulation(browser, staticOrigin)

  const live = await startLive(emptyDir)
  console.log(`Live server: ${live.origin}`)
  await smokeLive(browser, live)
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
