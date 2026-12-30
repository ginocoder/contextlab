# ContextLab

Offline classroom simulation of how an LLM request is assembled: tokens, context windows, memory retrieval, prompt order, and sampling.

## Run

```bash
npm install
npm test
npm run build
npm run preview
```

Optional base path: `VITE_BASE=/contextlab/ npm run build`

`npm run dev` and `npm run preview` stay fully usable with no `.env` and no server. Simulation needs no key.

Optional Live mode: copy `.env.example` to `.env`, set the provider values, then `npm run build` and `node server/index.mjs`, or `npm run dev:live` during development. The browser never receives the provider key.
