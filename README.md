# PromptStepLab

PromptStepLab is an interactive classroom lab that shows students what happens between typing a question and getting an answer from an AI app. Learners experiment with tokens, context windows, memory retrieval, prompt order, and sampling, and see the result of each choice right away.

By default everything runs as a simulation in the browser. It needs no API key and no account, and the same inputs always produce the same output, so a whole class sees the same results.

## What students explore

| Topic | What learners see |
| --- | --- |
| Tokens | How text is split into the pieces a model reads, using the `cl100k_base` tokenizer. |
| Context window | Which messages get dropped when a conversation is too long. |
| Memory | How an app retrieves stored notes and adds them to the prompt. |
| Prompt order | How rearranging instructions, notes, and questions changes the prompt. |
| Sampling | How temperature and other settings change which token is picked next. |
| Pipeline | One question moving through every stage. |

## Simple and Advanced

- **Simple** is the default. It is a guided path of six lessons. Each lesson has three slides: **The idea**, **Try it**, and **Wrap up**, which ends with a short check and a link to a related research paper. Move between slides with Back and Next, the slide indicator, or the left and right arrow keys.
- **Advanced** opens the full labs with more controls and presets, the complete pipeline, and a guided tour.

The switch in the header moves between the two and keeps the current inputs. The choice is saved in the browser under `promptsteplab.mode`. If that key is missing, a previously saved `contextlab.mode` value is read once and then stored under the new key. Instructors can share a link with `?mode=simple` or `?mode=advanced` to choose the starting view.

## Run the offline simulation

You need Node.js 22.22.2+, 24.15+, or 26+.

```bash
npm install
npm run dev
```

Open the address Vite prints, usually <http://localhost:5173>.

To create and preview a production build:

```bash
npm run build
npm run preview
```

The build goes to `dist/`, and `npm run preview` serves it at <http://127.0.0.1:4173>. To host the site under a subpath, build with `VITE_BASE=/promptsteplab/ npm run build`.

### What the simulation is

Simulation replies and probabilities come from a small teaching model that uses real sampling math. They illustrate how language models behave and are not output from a real model. The shaded strip in the prompt order lesson is a classroom illustration of position, not attention weights.

## Optional: Live API mode

Live mode sends the assembled prompt to a real OpenAI model through a small local Node server. The API key stays on the server and is never sent to the browser. Live mode starts switched off.

1. Copy the example settings: `cp .env.example .env`
2. Put your OpenAI API key in `PROMPTSTEPLAB_PROVIDER_API_KEY`. The other settings are described in [`.env.example`](.env.example).
3. Start the app with the server:

```bash
# For development
npm run dev:live

# Or serve the production build at http://127.0.0.1:8787
npm run build
node server/index.mjs
```

Then turn on **Live mode** in the app. Tokenization, retrieval, and context trimming still happen in the browser. The app shows only what the provider returns and says so when details such as token probabilities are missing.

> **Keep the Live server local.** It has no sign-in, and its request checks and rate limiting are not hardened for shared or public hosting. Anyone who can reach it can spend your provider credit. Use a key with a spending limit, stop the server when you are done, and never commit `.env`.

## Tests and checks

```bash
npm test              # unit and UI tests
npm run test:watch    # rerun tests as files change
npm run build         # typecheck, production build, bundle budget, and secret scan
npm run check:bundle  # recheck an existing dist/
npm run smoke         # headless browser smoke test
```

`npm run smoke` rebuilds `dist/` and walks through Simple, Advanced, and Live mode against a built-in mock provider. It runs on local ports only and never calls a real provider. It uses Playwright Chromium or an installed Chrome. If neither is found, run `npx playwright install chromium` or set `PROMPTSTEPLAB_CHROME_PATH`.

## Project layout

| Folder | Contents |
| --- | --- |
| `src/sim/` | Deterministic simulation engine |
| `src/fixtures/` | Example data, lessons, and citations |
| `src/ui/` | Simple and Advanced interfaces |
| `server/` | Optional Live API server and mock provider |
| `scripts/` | Bundle check and smoke test |
| `tests/` | Vitest suites and frozen expected outputs |

## License

[MIT](LICENSE)
