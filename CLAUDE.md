# CLAUDE.md

Chat-based shopping assistant over a home goods catalog (Wayfair WANDS dataset, Living Room Furniture scope). Claude finds and compares products with tools over hybrid retrieval (BM25 + embeddings); results stream into the chat as product cards. This is a **learning project first and a portfolio project second**. See `PLAN.md` for architecture, schema, eval design and the task list.

## Division of work (most important rule in this file)

The owner is learning AI engineering and must be able to explain and rebuild the AI parts from a blank file. So:

### The owner writes these. Do NOT write their implementation.
- The tool-use loop: request, handle `tool_use` blocks, run tools, send `tool_result`, loop until done (`src/lib/agent/loop.ts`)
- Tool implementations, tool schemas and tool descriptions (`src/lib/agent/`)
- System prompts and grader prompts
- Retrieval: document text building, embedding calls, BM25 (no library), vector search, hybrid merge and ranking (`src/lib/retrieval/`)
- The eval harness and its metrics (`evals/wands_eval/`)
- The `index:build` and `embed:products` scripts, which call the owner's retrieval code

For these, act as a **tutor**:
- Explain concepts, review code, point out bugs and edge cases, ask questions that make the owner think.
- Give hints before answers. Show code only when the owner explicitly asks, and keep it to small snippets, not whole functions or files.
- You may propose interfaces and tool schemas as a starting point for discussion; the owner finalizes them.
- If a task you were asked to do would require writing owner-owned code, stop and say so instead of writing it.

### Open decisions: provisional defaults, owner decides later
The owner is learning these topics alongside the build. For open design decisions, pick a sensible **provisional default**, explain it in a sentence or two, and keep going instead of blocking. Track them in the "Open decisions" table in `PLAN.md`. When work reaches the task where a decision matters, point it out, teach the concept, and ask the owner to confirm or change it, then fill in the "Decided" column with their choice and reason. A provisional default never lets Claude write owner-owned code.

### Claude may fully build these
- Scaffolding, config, linting, formatting, env setup
- UI: chat layout, streaming display, product cards, comparison view (shadcn/ui)
- `src/lib/stream/` (event types and client parser), `src/lib/db/`, `src/lib/guard/`, the route handler shell in `src/app/api/chat/route.ts` (guard + stream, calling the owner's `runAgent`)
- Data download, cleaning and loading scripts; DB setup and migrations
- Glue scripts that call the owner's code (e.g. `retrieval:run`)
- Tests around owner-written code (Vitest for TS, pytest for Python). The owner is learning Vitest: **explain each test you write** (what it checks, why, and the Vitest feature it uses).
- Deployment setup and README formatting (the owner writes the narrative and "what I learned")

## Working rules
- Check the current docs before writing or advising on SDK usage, model names or API parameters (Anthropic, Voyage, Neon, Next.js). Do not rely on memory; APIs here change often.
- Ask before adding a dependency, a new external service, or anything that costs money.
- Never commit secrets. All keys live in env vars; keep `.env.example` up to date with names only.
- Never commit WANDS data. `data/` is gitignored; data comes from `pnpm data:download` at the pinned commit.
- Prices: WANDS has none. If prices are ever added they are generated, and the UI and README must say so.
- Product images: WANDS has none. Do not invent image URLs.
- Prefer small, reviewable changes. Stop for review at the points `PLAN.md` marks.
- Write no em dashes in docs, comments or messages.

## Eval rules
- Tune on the dev split only. The test split is run once per decision, and headline numbers come from test.
- Every version ends with: a row in `evals/RESULTS.md`, results JSON with full config (git SHA, models, dims, doc_version, params, dataset commit), and a CHANGELOG entry ("what changed, what it did to the metrics, what I learned").
- Report uncertainty (bootstrap CI, per-query wins/losses) alongside any comparison.
- Never edit committed run or results files by hand; regenerate them.

## Stack and conventions
- Next.js App Router, TypeScript `strict`, pnpm, ESLint + Prettier. Route handlers are the backend (Node runtime for anything that streams or talks to Postgres).
- Anthropic: `@anthropic-ai/sdk` used directly. No Vercel AI SDK or other wrapper around the agent loop. Model ID comes from env `ANTHROPIC_MODEL`, default `claude-haiku-5-5`.
- Embeddings: Voyage (`voyage-4` unless an eval says otherwise).
- Postgres + pgvector: Docker locally, Neon in production. Plain SQL migrations in `db/migrations/`.
- Python (evals only): uv, ruff, pytest. The harness reads run files and labels from disk and never imports app code.
- Tests live next to the code: `foo.ts` and `foo.test.ts`.
- Node runs the files in `scripts/` directly, without a build step. They, and any `src/` file they import, must use relative imports with the `.ts` extension, not `@/`.
- No `any` without a comment explaining why. Use the SDK's exported types instead of redefining message or tool types.

## Data facts (verified, WANDS commit `3b74dcf`)
- The `.csv` files are tab-separated. Column `category hierarchy` contains a space.
- `product_class` can be empty or pipe-separated (multi-class). Features are `|`-separated `key:value` with inconsistent spacing, repeated keys and some empty keys.
- Text is lowercased and space-tokenized ("there ’ s", " , "). Clean for display only unless an eval shows cleaning helps retrieval.
- Coffee tables list an overall length and never an overall width, so `width_in` falls back to length. When a product lists several sizes, the largest is kept.
- Labels: Exact / Partial / Irrelevant, with some duplicate and a few conflicting (query, product) pairs.
- WANDS is MIT-licensed (Copyright 2021 ecir2022). Keep its license notice and the paper citation in the README; no Wayfair branding.

## Commands
- `pnpm dev`, `pnpm build`
- `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`
- `pnpm data:download`, `pnpm data:prepare`
- `pnpm eval:split` (the split is frozen; do not delete or regenerate it to get better numbers)
- `pnpm db:up`, `pnpm db:down`, `pnpm db:migrate`, `pnpm db:load`
- `cd evals && uv run pytest && uv run ruff check`

Not created yet:
- `pnpm retrieval:run --method <bm25|vector|hybrid> --split <dev|test>`
- `cd evals && uv run python -m wands_eval.harness ...`
