import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

const base = process.env.VITE_BASE ?? process.env.PROMPTSTEPLAB_BASE ?? '/'
const liveProxy = process.env.PROMPTSTEPLAB_LIVE_DEV === '1' ? process.env.PROMPTSTEPLAB_LIVE_PROXY ?? 'http://127.0.0.1:8787' : undefined

export default defineConfig({
  base,
  plugins: [preact()],
  server: liveProxy
    ? {
        proxy: {
          '/api': { target: liveProxy, changeOrigin: true },
        },
      }
    : undefined,
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('js-tiktoken')) return 'cl100k'
        },
      },
    },
  },
})
