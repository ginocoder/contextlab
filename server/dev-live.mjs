import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const apiPort = process.env.PROMPTSTEPLAB_PORT || '8787'

const api = spawn(process.execPath, ['server/index.mjs', '--api-only'], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, PROMPTSTEPLAB_PORT: apiPort },
})

const vite = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '--host', '127.0.0.1'], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, PROMPTSTEPLAB_LIVE_DEV: '1', PROMPTSTEPLAB_LIVE_PROXY: `http://127.0.0.1:${apiPort}` },
})

function shutdown() {
  api.kill('SIGTERM')
  vite.kill('SIGTERM')
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
api.on('exit', (code) => {
  if (code) process.exit(code)
})
vite.on('exit', (code) => {
  api.kill('SIGTERM')
  process.exit(code ?? 0)
})
