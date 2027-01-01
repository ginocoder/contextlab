// Production build helper, shell bundle budget, and client secret scan.
// Usage: node scripts/check-bundle.mjs [--build] [--out-dir <dir>]
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const VITE_BIN = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')

export const SHELL_BUDGET_BYTES = 150_000
export const SECRET_NEEDLES = ['API_KEY', 'PROMPTSTEPLAB_PROVIDER', 'Authorization', 'sk-']
// Present only when @preact/preset-vite bundles preact/debug, as it does under NODE_ENV=test.
const DEV_MARKER = 'Improper nesting of table'

const isLazyTokenizer = (file) => /^cl100k-[\w-]+\.js$/.test(basename(file))

/** Run a production Vite build even when called from vitest (NODE_ENV=test). */
export function buildProduction({ outDir = join(ROOT, 'dist'), rootBase = false } = {}) {
  const env = { ...process.env, NODE_ENV: 'production' }
  delete env.VITEST
  delete env.TEST
  delete env.MODE
  delete env.DEV
  delete env.PROD
  if (rootBase) {
    env.VITE_BASE = '/'
    delete env.PROMPTSTEPLAB_BASE
  }
  execFileSync(process.execPath, [VITE_BIN, 'build', '--mode', 'production', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ROOT,
    env,
    stdio: 'pipe',
  })
  return outDir
}

function listFiles(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? listFiles(path) : [path]
    })
}

export function checkBundle(dist = join(ROOT, 'dist'), budget = SHELL_BUDGET_BYTES) {
  const indexPath = join(dist, 'index.html')
  if (!existsSync(indexPath)) throw new Error(`${indexPath} is missing. Run npm run build first.`)

  const shell = []
  const lazy = []
  const findings = []
  const errors = []
  const html = readFileSync(indexPath, 'utf8')

  for (const file of listFiles(dist)) {
    const name = relative(dist, file)
    const data = readFileSync(file)
    const text = data.toString('utf8')
    for (const needle of SECRET_NEEDLES) {
      if (text.includes(needle)) findings.push(`${name}: ${needle}`)
    }
    if (!/\.(js|mjs|css|html)$/.test(file)) continue
    if (text.includes(DEV_MARKER)) errors.push(`${name} contains preact debug code, so this is not a production build.`)
    const entry = { file: name, gzip: gzipSync(data).length }
    if (isLazyTokenizer(file)) {
      lazy.push(entry)
      if (html.includes(basename(file))) errors.push(`${name} is loaded eagerly from index.html.`)
    } else {
      shell.push(entry)
    }
  }

  const sum = (list) => list.reduce((total, entry) => total + entry.gzip, 0)
  const shellGzip = sum(shell)
  const lazyGzip = sum(lazy)
  if (!shell.some((entry) => entry.file.endsWith('.js'))) errors.push('No shell JS bundle found.')
  if (lazy.length === 0) errors.push('No lazy cl100k chunk found.')
  if (shellGzip > budget) errors.push(`Shell bundle is ${shellGzip} gzip bytes, over the ${budget} byte budget.`)
  if (findings.length) errors.push(`Secret scan findings: ${findings.join(', ')}`)

  return { shell, lazy, shellGzip, lazyGzip, budget, findings, errors }
}

export function formatReport(report) {
  const lines = ['Bundle check (gzip bytes):']
  for (const entry of [...report.shell, ...report.lazy]) lines.push(`  ${entry.file}: ${entry.gzip}`)
  lines.push(`Shell total (JS + CSS + HTML, excluding lazy cl100k): ${report.shellGzip} / ${report.budget} ${report.shellGzip <= report.budget ? 'PASS' : 'FAIL'}`)
  lines.push(`Lazy cl100k chunk: ${report.lazyGzip}`)
  lines.push(`Secret scan (${SECRET_NEEDLES.join(', ')}): ${report.findings.length ? `FAIL (${report.findings.length} findings)` : 'CLEAN'}`)
  for (const error of report.errors) lines.push(`ERROR: ${error}`)
  return lines.join('\n')
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isDirect) {
  const args = process.argv.slice(2)
  const outIndex = args.indexOf('--out-dir')
  const outDir = outIndex >= 0 ? resolve(args[outIndex + 1]) : join(ROOT, 'dist')
  if (args.includes('--build')) buildProduction({ outDir })
  const report = checkBundle(outDir)
  console.log(formatReport(report))
  if (report.errors.length) process.exit(1)
}
