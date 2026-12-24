# Living Room Shopping Assistant

A chat assistant that finds and compares living room furniture from a real product catalog, using Claude with tools over hybrid retrieval (BM25 + embeddings).

**Status:** foundations only. The data pipeline and database work; retrieval, evals and the chat are not built yet. See [PLAN.md](PLAN.md).

<!-- Owner: what you built, measured results and what you learned go here. -->

## Setup

You need Node 22.18 or newer, pnpm, Docker and [uv](https://docs.astral.sh/uv/).

```bash
pnpm install
cp .env.example .env.local
```

Set `DATABASE_URL` in `.env.local`. For the local Docker database, use:

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/shopping_assistant
```

The API keys are not used yet. Then prepare the data and start the app:

```bash
pnpm data:download   # WANDS at a pinned commit, about 96 MB
pnpm data:prepare    # writes data/processed/, including report.md
pnpm db:up
pnpm db:migrate
pnpm db:load
pnpm dev
```

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
cd evals && uv run pytest && uv run ruff check
```

## Data

Products and relevance labels come from [WANDS](https://github.com/wayfair/WANDS), limited to living room furniture. The data is downloaded by a script and is not stored in this repository. WANDS has no prices and no product images. This project is not affiliated with or endorsed by Wayfair.

> Chen, Y., Liu, S., Liu, Z., Sun, W., Baltrunas, L., & Schroeder, B. (2022). WANDS: Dataset for Product Search Relevance Assessment. Proceedings of the 44th European Conference on Information Retrieval.

<details>
<summary>WANDS license (MIT)</summary>

```
MIT License

Copyright (c) 2021 ecir2022

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

## License

The code is under the [MIT License](LICENSE).
