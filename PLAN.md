# PLAN: AI shopping assistant (v1)

Status: Phase A tasks 1 to 4 are built. Task 5 is half done: the query split is decided, the label rule is not.
Decisions already made: catalog scope = Living Room Furniture, chat model = Claude Haiku 5.5, live demo behind a passcode, no prices in v1.

---

## 0. Key design decisions

1. **Scoping by 1 or 2 product classes does not work for evaluation.** Two classes give 20 to 30 eval queries, and 20 to 70% of those queries' Exact products live in *other* classes (e.g. only 29% of "Wall Art" queries' Exact products are in the Wall Art class). Scoping by category hierarchy fixes coverage. Chosen: `Furniture / Living Room Furniture`: 7,834 products, 57 eval queries, 87% of their Exact labels inside scope.
2. **57 queries is a small eval set.** Differences of a few nDCG points between methods may be noise. The eval design below reports confidence intervals and per-query wins/losses for that reason. Expanding to Living + Bedroom (85 queries) or Living + Bedroom + Dining (110) costs almost nothing (all far under Voyage's free tier) if the numbers turn out too noisy.
3. **Build the eval before the chat UI.** The retrieval metrics are what tell I whether BM25, embeddings or hybrid is better. If the chat comes first I will tune by vibes. v1 tasks are ordered eval-first.
4. **v1 is ambitious for 2 to 3 weekends** given that I write BM25, embeddings, hybrid, the eval harness and the tool loop myself. There is a cut line in section 6.
5. **"Extended thinking" in v2 needs reframing.** The course teaches `budget_tokens`; current models reject it with a 400. On Haiku 5.5, thinking is adaptive and on by default, `{type: "disabled"}` is allowed only at effort `high` or below, and depth is controlled with `output_config.effort` (default `medium`). So v2 compares thinking off vs adaptive at different effort levels, not token budgets.
6. **v3 (image input) cannot be visual similarity.** WANDS has no product images or image URLs. v3 will have to be "photo in, Claude describes it, text retrieval out". That is still a good feature, but say so honestly in the README. Product cards in v1 have no photos either.
7. **Rate limits and a spend cap belong in v1, not "later"**, because the deployed endpoint spends my credits. The passcode handles most of it; a per-passcode limit and a daily cap in code cost an hour.
8. **Don't use the Vercel AI SDK for the agent loop.** It hides exactly the loop I want to learn. Use `@anthropic-ai/sdk` directly; the streaming transport to the browser is a small custom protocol (section 1).

---

## 1. Architecture: request flow

```
Browser (chat UI)
  │  POST /api/chat  { passcode, messages }            [CLAUDE] UI + transport
  ▼
Route handler (Node runtime, streaming Response)
  │  guard: passcode → rate limit → daily spend cap     [CLAUDE]
  │  runAgent(messages, emit)                            [ME] tool-use loop
  │     ├─ client.messages.stream(model, system, tools, messages)
  │     │     text deltas ──────────► emit({type:"text_delta"})
  │     ├─ stop_reason == "tool_use":
  │     │     for each tool_use block (in parallel):
  │     │        emit({type:"tool_call"})
  │     │        result = tools[name](input)             [ME] tool impls
  │     │            └─ retrieval.search(query, opts)    [ME] BM25 / vector / hybrid
  │     │                  ├─ BM25 index (in memory)
  │     │                  └─ Postgres + pgvector (Neon)
  │     │        emit({type:"products"|"comparison"})  ← full card data to the UI
  │     │        tool_result = compact text/JSON for Claude
  │     │     append assistant msg + ONE user msg with all tool_results, loop
  │     └─ stop_reason == "end_turn" → emit({type:"done", usage})
  ▼
NDJSON stream → browser parses events → renders text, tool activity, product cards, comparison table
```

Key idea: **two channels per tool call**. Claude gets a compact result (ids, names, a few attributes) to keep tokens low; the UI gets full card data through a separate `products` event. The event types live in one shared file (`src/lib/stream/events.ts`) and are the contract between your loop and my UI.

Draft event protocol (for discussion):

| event | fields |
|---|---|
| `text_delta` | `text` |
| `tool_call` | `id`, `name`, `input` |
| `products` | `toolUseId`, `products: ProductCard[]` |
| `comparison` | `toolUseId`, `productIds`, `rows: {attribute, values[]}[]` |
| `error` | `message`, `retryable` |
| `done` | `usage` (input/output tokens), `stopReason` |

---

## 2. Folder structure

```
.
├── CLAUDE.md  PLAN.md  README.md  CHANGELOG.md  LICENSE
├── src/
│   ├── app/
│   │   ├── page.tsx                  [CLAUDE] chat page
│   │   └── api/chat/route.ts         [CLAUDE] shell: guard + stream; calls runAgent
│   ├── components/
│   │   ├── chat/                     [CLAUDE] message list, input, tool activity
│   │   ├── product/                  [CLAUDE] ProductCard, ComparisonTable
│   │   └── ui/                       [CLAUDE] shadcn/ui
│   └── lib/
│       ├── agent/                    [ME] loop.ts, tools.ts, prompts.ts, toolSchemas.ts
│       ├── retrieval/                [ME] docText.ts, bm25.ts, embed.ts, vector.ts, hybrid.ts
│       ├── stream/                   [CLAUDE] events.ts (shared types), client parser
│       ├── db/                       [CLAUDE] client, product queries
│       └── guard/                    [CLAUDE] passcode, rate limit, spend cap
├── scripts/                          [CLAUDE] data:download, data:prepare, db:migrate, db:load,
│                                              retrieval:run (glue that calls your retrieval)
│                                     [ME]     index:build, embed:products (call your retrieval code)
├── db/migrations/*.sql               [CLAUDE]
├── evals/                            Python (uv)
│   ├── wands_eval/                   [ME] metrics.py, harness.py, report.py
│   ├── tests/                        [CLAUDE] tests around your metrics (cross-checked vs a library)
│   ├── splits/living_room.json       committed query split
│   ├── runs/<version>/*.jsonl        ranked results per method
│   ├── results/<version>.json        metrics + config
│   └── RESULTS.md                    table across versions
└── data/                             gitignored: raw/ (WANDS @ pinned commit), processed/
```

Tests: `*.test.ts` next to the file they test.

---

## 3. Data model

### Source facts (verified on WANDS commit `3b74dcf`, 2022-01-18)

- The `.csv` files are **tab-separated**.
- `product.csv` columns: `product_id, product_name, product_class, category hierarchy` (with a space), `product_description, product_features, rating_count, average_rating, review_count`.
- `query.csv`: `query_id, query, query_class`. `label.csv`: `id, query_id, product_id, label`.
- 42,994 products, 480 queries, 233,448 labels (25,614 Exact, 146,633 Partial, 61,201 Irrelevant).

### Postgres schema (draft)

```sql
create extension if not exists vector;

create table products (
  id              integer primary key,          -- WANDS product_id
  name            text not null,
  classes         text[] not null default '{}',  -- product_class split on '|'
  category_path   text[] not null default '{}',  -- 'category hierarchy' split on '/'
  description     text,                          -- null when empty (1,004 in scope)
  features        jsonb not null,                -- { key: [values...] } (keys repeat in source)
  width_in        numeric, depth_in numeric, height_in numeric,  -- parsed from features, nullable
  rating_count    integer, average_rating numeric, review_count integer,  -- null for 1,864 in scope
  doc_text        text,                          -- written by YOUR doc builder
  doc_version     text                           -- which doc builder produced doc_text
);

create table embedding_sets (                    -- one row per experiment
  id          serial primary key,
  model       text not null,                     -- e.g. voyage-4
  dims        integer not null,
  doc_version text not null,
  created_at  timestamptz default now()
);

create table product_embeddings (
  set_id      integer references embedding_sets(id),
  product_id  integer references products(id),
  embedding   vector(1024) not null,
  primary key (set_id, product_id)
);
-- HNSW index per set once the set is final; exact search is fast enough at 7.8k rows for evals.

create table usage_log (                         -- for spend cap + v5 cost numbers
  id bigserial primary key, created_at timestamptz default now(),
  passcode_id text, model text, input_tokens int, output_tokens int,
  cache_read_tokens int, cache_write_tokens int, latency_ms int
);
```

Eval data (queries, labels, splits) stays in files under `data/processed/` and `evals/`, not in Postgres. The Python harness should not need a database.

### Storage recommendation

**Postgres + pgvector everywhere: Docker locally, Neon in production.** Skip the SQLite/JSON stage: it is a second code path you would delete within a week. Neon over Supabase because it has a Vercel integration and database branching (handy for trying a new embedding set without touching prod), and you do not need Supabase's auth/storage. Neon Free (checked today): 1 GB storage per project, 100 CU-hours per month, scale to zero after 5 minutes idle (first request after idle is slower). Living Room at 1024 dims is roughly 32 MB of vectors, so storage is not a concern.

**BM25 index:** built offline by your code, serialized to a file, loaded in memory by the route handler. 7.8k documents is small. Alternative (open decision): postings in Postgres tables, scored in TS. Only worth it if the corpus grows.

**Embeddings: `voyage-4`.** Verified today on Voyage's pricing page: voyage-4 is $0.06 per 1M tokens with 200M free tokens; voyage-4-lite is $0.02 with 200M free; voyage-3.5 (older) has **no** free tokens. Living Room name + description is about 0.8M tokens, so experiments are effectively free. Output dims (2048/1024/512/256) are an experiment you can run: 1024 vs 512 is a nice eval row.

---

## 4. Draft tool schemas (discussion only; you finalize names, descriptions and fields)

```jsonc
{
  "name": "search_products",
  "input_schema": {
    "type": "object",
    "properties": {
      "query":   { "type": "string" },                  // Claude rewrites the user's need into a search query
      "limit":   { "type": "integer", "minimum": 1, "maximum": 20 },
      "classes": { "type": "array", "items": { "type": "string" } },   // enum from the in-scope class list?
      "max_width_in": { "type": "number" },             // "fits a small living room"
      "min_rating":   { "type": "number" }
    },
    "required": ["query"],
    "additionalProperties": false
  }
}
{ "name": "get_product",      "input_schema": { "properties": { "product_id": { "type": "integer" } }, "required": ["product_id"] } }
{ "name": "compare_products", "input_schema": { "properties": {
    "product_ids": { "type": "array", "items": { "type": "integer" }, "minItems": 2, "maxItems": 4 },
    "attributes":  { "type": "array", "items": { "type": "string" } }   // optional focus: width, material, ...
  }, "required": ["product_ids"] } }
```

Questions for you to think about (not answered on purpose):
- Should `compare_products` do any comparing, or only return an aligned attribute table and let Claude reason? (Tools fetch data; models reason. Why does that matter for evals?)
- Should filters be applied before or after hybrid ranking, and what happens to recall@k when a filter removes most candidates?
- `classes` as a free string or an enum? What does Claude do with "couch" if the class is "Sofas"?
- What goes in the compact `tool_result` for Claude vs the `products` event for the UI?
- Dimension filters need parsed numeric dims. Measured during data prep: 89% of in-scope products have a width, 85% a depth and 89% a height. The rest are unknown, so decide what a width filter does with them.

SDK notes to recheck in the docs when you write the loop (from the current Claude API reference, as of today): `strict: true` on a tool requires `additionalProperties: false` and `required`; with parallel tool calls, send **all** `tool_result` blocks back in **one** user message; return failures as `tool_result` with `is_error: true`; parse tool input as JSON, never by string matching.

---

## 5. Eval design

### Query set
- Eval queries: queries with at least 1 Exact label where at least 50% of their Exact products are in Living Room scope. 57 queries; 1 has no `query_class`. In-scope Exact products per query: median 21, min 1, max 433 (8 queries have 2 or fewer).
- Relevance is computed **against in-scope products only**. Exact products outside scope (13%) can't be retrieved, so they are excluded from the denominator. Write that sentence in the README.

### Split (decided)
- Stratified by `query_class`, seed 42, in `evals/splits/living_room.json`: **dev 20 / test 37**. Classes with a single query share one group. `pnpm eval:split` refuses to change the file once it exists.
- Queries that name a specific product ("sancroft armchair") are not balanced: roughly 4 of 20 in dev and 4 of 37 in test. Report them separately from descriptive queries where it matters.
- Anything you tune (RRF k, weights, doc text fields, dims) is chosen on dev. Headline numbers are test. Report all 57 as a secondary row.

### Metrics
- **nDCG@10** with graded gains. You choose the gain for Exact vs Partial and justify it in the README.
- **Recall@10, Recall@50** with Exact as relevant (Recall@50 is what matters for a hybrid candidate pool).
- **MRR@10** (how soon the first Exact appears).
- **judged@10**: fraction of top-10 results that have any label for that query. Unjudged products are treated as Irrelevant, and this number tells you how much that assumption is doing. It matters most for embeddings, which surface products that the original WANDS search system never showed to annotators.
- **Uncertainty**: paired bootstrap 95% CI on the difference between methods, plus a per-query win/tie/loss count. With 37 test queries this is not optional.
- Latency p50/p95 per method (cheap to collect, useful in v5).

### Methods compared in v1
`bm25`, `vector`, `hybrid` (one or two merge strategies). Each produces a run file. Later versions add rows: e.g. "Claude-rewritten query" vs raw query (shows what the chat layer adds to retrieval), effort levels in v2.

### How results are stored and compared
- TS script `pnpm retrieval:run --method hybrid --split test` calls your retrieval code and writes `evals/runs/<version>/<method>.jsonl`: one line per query `{query_id, ranked: [product_id...], latency_ms}`. This TS/Python boundary means the Python harness never imports app code.
- Python harness reads runs + labels + split, writes `evals/results/<version>.json` with metrics **and config** (git SHA, embedding model + dims, doc_version, BM25 params, merge params, dataset commit).
- A small report script renders `evals/RESULTS.md`: one table, rows = version × method, columns = metrics with CI. Commit runs and results; they are small.
- Rule: a version is not done until its row exists in `RESULTS.md` and the CHANGELOG says what changed and why the numbers moved.

### Data quality issues that touch the eval
- 1,467 duplicate (query, product) label pairs; 14 of them have conflicting labels. You pick a rule (e.g. keep the highest grade) and document it.
- 101 of 480 queries have no Exact label at all (not relevant for Living Room's 57, which all have one).
- Queries are short search-box text with real typos ("small loving roomtables", "tjat ate"), not conversational requests. v1 metrics measure retrieval, not the chat experience.

---

## 6. v1 tasks (in order)

**Phase A: foundations** (tasks 1 to 4 done)
1. [CLAUDE] Scaffold: Next.js App Router + TS strict, pnpm, ESLint, Prettier, Vitest, shadcn/ui, `.env.example`, `.gitignore` (incl. `data/`, `.env*`), MIT LICENSE for the code, README skeleton with WANDS attribution and citation.
2. [CLAUDE] `evals/` Python project with uv, ruff, pytest.
3. [CLAUDE] `data:download`: fetch WANDS at pinned commit `3b74dcf`. `data:prepare`: parse TSV; split classes; parse features to `{key: [values]}` (normalize `key : value` vs `key:value`, drop parts with an empty key (about 50k across the full corpus), keep repeated keys); parse dims; cast ratings; filter Living Room; select eval queries; write `data/processed/*.jsonl` and a data report.
4. [CLAUDE] Docker Postgres + pgvector, SQL migrations (schema above), `db:load`.
5. [ME] Confirm or change provisional decisions 2 and 4 (label dedupe, query split) after Claude explains them. [CLAUDE] writes the split file from the chosen rule.

**Phase B: retrieval + eval (the core)**
6. [ME] Doc text builder: which fields and which of the 7,962 feature keys go into the text, raw vs detokenized text. Version it (`doc_version`).
7. [ME] BM25: tokenizer, index build, scoring, serialization. Then [CLAUDE] Vitest tests around it (and explains them).
8. [ME] Embedding pipeline: Voyage calls in batches, document vs query input type, retries, store into `product_embeddings`.
9. [ME] Vector search (pgvector query) and hybrid merge.
10. [CLAUDE] `retrieval:run` glue script producing run files from your `search()` interface.
11. [ME] Python eval harness: metrics, bootstrap CI, per-query wins/losses, results JSON. Then [CLAUDE] tests that cross-check your metrics against an established library on the same inputs, plus the `RESULTS.md` renderer.
12. [ME] First results: BM25 vs vector vs hybrid on dev, pick settings, run test once. Write down what surprised you. (Prediction to check: brand/model-name queries like "sancroft armchair" or "zachary 72.5" favour BM25.)

**Phase C: chat**
13. [ME] Finalize tool schemas, tool descriptions and the system prompt (I review).
14. [ME] Tool implementations on top of your retrieval, with the two-channel results.
15. [ME] Streaming tool-use loop emitting the event protocol. [CLAUDE] writes `events.ts` first so we agree on the contract.
16. [CLAUDE] Route handler shell: passcode, per-passcode rate limit (Postgres table, no new service), daily spend cap from `usage_log`.
17. [CLAUDE] Chat UI: streaming text, tool activity, product cards (no images: class icon + key attributes), comparison table, error states.
18. [CLAUDE] Vitest tests for your loop with a mocked SDK stream: tool_use round trip, parallel tool calls, tool error path, max-iterations guard.
19. [ME] Manual check: 10 to 15 realistic conversational prompts, read transcripts, note failure modes for v2.

**Phase D: ship**
20. [CLAUDE] Neon project, migrations, load data and embeddings, Vercel project + env vars, deploy.
21. [ME] README narrative: what you built, measured results, what you learned. [CLAUDE] formatting, architecture diagram, setup instructions.
22. [ME] CHANGELOG v1 entry.

**Cut line if time runs short:** finish A + B + C and deploy with a minimal UI (text plus plain cards, comparison view later). Do not cut the eval or the passcode.

---

## 7. Risks and open decisions

### Risks
| Risk | Mitigation |
|---|---|
| 57 eval queries: real differences may be inside the noise | Bootstrap CIs, per-query wins/losses; expand to Living + Bedroom if CIs overlap everywhere |
| Unjudged products scored as Irrelevant penalize embeddings | Report judged@10; spot-check unjudged top results by hand for a few queries |
| Source text is lowercased and space-tokenized ("there ’ s", " , ") | Decide raw vs cleaned for indexing (eval it); clean for display only in the UI |
| Descriptions empty for 1,004 in-scope products; `product_class` empty for 659 | Doc text must not rely on either alone; class can fall back to category path |
| Feature noise (warranty, compliance, country of origin, 7,962 keys) | Whitelist in the doc builder; measure doc variants as eval rows |
| No images, no prices | Text-only cards; README states it; v3 reframed (see section 0) |
| Haiku 5.5 tool-choice quality on vague requests | Manual transcript review in task 19; model comparison is a cheap eval row later |
| v5 caching: the minimum cacheable prefix is model-dependent; system prompt + 3 tools may fall under Haiku's minimum and silently not cache | Check `usage.cache_read_input_tokens` early in v5; check the minimum in the docs then |
| Neon scale-to-zero cold start; in-memory BM25 load on serverless cold start | Measure in v1, record in README, fix only if it hurts |
| Product text in tool results is third-party data (prompt injection surface) | Low risk with this dataset; note it now, guard in "later" |
| Haiku 5.5 has no server-side refusal fallback | Handle `stop_reason: "refusal"` as an `error` event in the loop |

### License (WANDS)
MIT, "Copyright (c) 2021 ecir2022". It permits use, modification and redistribution, including in a public portfolio repo, if the copyright and permission notice are kept with copies. Plan: don't commit the raw data (download script at a pinned commit instead), include the WANDS license text and the paper citation in the README, and don't use Wayfair branding in the demo. MIT is written for "software and associated documentation", so applying it to a dataset is a little unusual, but the authors chose it and it is permissive. Not legal advice.

### Open decisions: provisional defaults

The work goes ahead on these defaults. Each one is **provisional**: when you reach the task in the "Revisit at" column, Claude explains the concept, and you confirm the default or change it. Record your final choice and your reason in the "Decided" column, which makes a good README and interview story.

| # | Decision | Provisional default | Why this default | Learn first | Revisit at | Decided |
|---|---|---|---|---|---|---|
| 1 | Where the BM25 index lives | Built offline, serialized to a file, loaded in memory | 7.8k docs is small; simplest path; no SQL needed to understand scoring | How an inverted index works (postings, df, doc length) | Task 7 | |
| 2 | Conflicting duplicate labels (14 pairs) | Keep the highest grade (Exact > Partial > Irrelevant); collapse other duplicates | Affects 14 of 233k labels, so any rule is fine; this one is easy to state | Why label noise matters less than label coverage | Task 5 | |
| 3 | nDCG gains | Exact = 2, Partial = 1, Irrelevant = 0, linear gain | Standard graded scale; Partial counts, but half as much as Exact | DCG, ideal DCG, linear vs exponential gain | Task 11 | |
| 4 | Query split | Stratified by `query_class`, seed 42: dev 20 / test 37 | Keeps a test set you never tune on, which is the honest default | Overfitting to an eval set; why dev/test applies to retrieval too | Task 5 | 20 dev / 37 test, 2026-12-24. Reason: (owner to add) |
| 5 | Document text | `doc_v1` = name + classes + category path + description, raw text (no detokenizing). `doc_v2` adds a short feature whitelist (style, color, material, dimensions) as a second eval row | Start minimal and add fields only when an eval row shows they help | What BM25 and embeddings each gain or lose from noisy fields | Task 6 | |
| 6 | Hybrid merge | Reciprocal Rank Fusion (RRF), k = 60, BM25 and vector top 50 each. Normalized weighted score as a later eval row | RRF needs no score calibration and has one parameter | Why BM25 and cosine scores aren't on the same scale | Task 9 | |
| 7 | Embedding model and dims | `voyage-4`, 1024 dims. 512 dims as a later eval row | Inside the free tier; 1024 is a safe middle size | Matryoshka embeddings; storage vs quality | Task 8 | |
| 8 | Tool-loop limit | At most 6 model calls per user message. At the limit, make one last call with tools disabled (`tool_choice: {type: "none"}`, recheck in docs) so Claude answers with what it has, and log it | Bounds cost and latency; the user still gets an answer instead of an error | Agent loops, failure modes, cost control | Task 15 | |
| 9 | Package manager | pnpm | Fast, strict about dependencies, common in Next.js projects | Nothing; change it anytime before scaffolding | Task 1 | |
