import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildProduction, checkBundle, formatReport, SECRET_NEEDLES, SHELL_BUDGET_BYTES } from '../scripts/check-bundle.mjs'

const ROOT = resolve(import.meta.dirname, '..')
let work: string
let dist: string

function fakeDist(name: string, shellJs: string, head = '') {
  const dir = join(work, name)
  mkdirSync(join(dir, 'assets'), { recursive: true })
  writeFileSync(join(dir, 'index.html'), `<html><head>${head}<script type="module" src="/assets/index-a.js"></script></head></html>`)
  writeFileSync(join(dir, 'assets', 'index-a.js'), shellJs)
  writeFileSync(join(dir, 'assets', 'cl100k-a.js'), 'export default "ranks"'.repeat(50))
  return dir
}

beforeAll(() => {
  // Build outside dist/ so this file does not race the Phase 4 scan test.
  work = mkdtempSync(join(tmpdir(), 'promptsteplab-bundle-'))
  dist = buildProduction({ outDir: join(work, 'dist') })
}, 60_000)

afterAll(() => {
  if (work) rmSync(work, { recursive: true, force: true })
})

describe('phase 5 bundle check', () => {
  it('is wired into npm run build', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts.build).toMatch(/vite build && node scripts\/check-bundle\.mjs/)
  })

  it('keeps the production shell within 150 KB gzip and reports the lazy cl100k chunk separately', () => {
    const report = checkBundle(dist)
    const summary = formatReport(report)
    expect(summary).toContain(`Shell total (JS + CSS + HTML, excluding lazy cl100k): ${report.shellGzip} / 150000 PASS`)
    expect(summary).toContain(`Lazy cl100k chunk: ${report.lazyGzip}`)
    expect(summary).toContain('CLEAN')
    expect(SHELL_BUDGET_BYTES).toBe(150_000)
    expect(report.errors).toEqual([])
    expect(report.shellGzip).toBeGreaterThan(0)
    expect(report.shellGzip).toBeLessThanOrEqual(SHELL_BUDGET_BYTES)
    expect(report.shell.some((entry) => entry.file.includes('cl100k'))).toBe(false)
    expect(report.lazy).toHaveLength(1)
    expect(report.lazyGzip).toBeGreaterThan(0)
    expect(report.findings).toEqual([])
  })

  it('fails when the shell exceeds the budget', () => {
    const report = checkBundle(dist, 1000)
    expect(report.errors.join('\n')).toMatch(/over the 1000 byte budget/)
  })

  it('fails on each secret marker, an eager tokenizer, and a non-production bundle', () => {
    expect(checkBundle(fakeDist('ok', 'console.log(1)')).errors).toEqual([])
    SECRET_NEEDLES.forEach((needle, i) => {
      const report = checkBundle(fakeDist(`leak-${i}`, `const v = "${needle}x"`))
      expect(report.findings).toHaveLength(1)
      expect(report.errors.join('\n')).toContain('Secret scan findings')
    })
    const eager = checkBundle(fakeDist('eager', '1', '<link rel="modulepreload" href="/assets/cl100k-a.js">'))
    expect(eager.errors.join('\n')).toMatch(/loaded eagerly/)
    const dev = checkBundle(fakeDist('dev', 'const m = "Improper nesting of table."'))
    expect(dev.errors.join('\n')).toMatch(/not a production build/)
  })
})
