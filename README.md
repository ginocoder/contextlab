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

## Simple and Advanced

The app opens in Simple mode, a six-step guided path. The switch in the header moves to the full Advanced labs and keeps your current inputs. The choice is saved in `localStorage` under `contextlab.mode`, and `?mode=simple` or `?mode=advanced` overrides it.

Each Simple lesson has three slides: The idea, Try it, and Wrap up. Move between them with Back, Next, the slide indicator, or the left and right arrow keys. The Wrap up slide links to one research paper per lesson. These citations are static data in `src/fixtures/simple.ts`, and the app never fetches them.

## Checks

```bash
npm run build         # typecheck, production build, bundle budget and secret scan
npm run check:bundle  # recheck an existing dist/
npm run smoke         # headless browser smoke test on free loopback ports
```

`npm run smoke` rebuilds `dist/` with base `/` and uses Playwright Chromium or an installed Chrome. If neither is found, run `npx playwright install chromium` or set `CONTEXTLAB_CHROME_PATH`.
