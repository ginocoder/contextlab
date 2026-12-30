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

## Checks

```bash
npm run build         # typecheck, production build, bundle budget and secret scan
npm run check:bundle  # recheck an existing dist/
npm run smoke         # headless browser smoke test on free loopback ports
```

`npm run smoke` rebuilds `dist/` with base `/` and uses Playwright Chromium or an installed Chrome. If neither is found, run `npx playwright install chromium` or set `CONTEXTLAB_CHROME_PATH`.
