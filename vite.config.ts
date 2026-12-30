import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

const base = process.env.VITE_BASE ?? process.env.CONTEXTLAB_BASE ?? '/'

export default defineConfig({
  base,
  plugins: [preact()],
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
