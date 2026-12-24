// Turns raw WANDS files into the Living Room catalog and its eval queries:
//   data/processed/products.jsonl   in-scope products, cleaned
//   data/processed/queries.jsonl    eval queries (no dev/test split yet, see PLAN.md task 5)
//   data/processed/labels.jsonl     labels for those queries on in-scope products
//   data/processed/report.md        counts and data quality numbers
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PROCESSED_DIR, RAW_DIR } from "./lib/paths.ts";
import {
  dedupeLabels,
  LABEL_GRADES,
  parseTsv,
  toProduct,
  type Label,
  type Product,
} from "./lib/wands.ts";

const SCOPE = ["Furniture", "Living Room Furniture"];
/** A query is an eval query when at least this share of its Exact products is in scope. */
const MIN_EXACT_SHARE = 0.5;

const read = (name: string) => readFile(join(RAW_DIR, name), "utf8");
const write = (name: string, text: string) => writeFile(join(PROCESSED_DIR, name), text);
const jsonl = (rows: unknown[]) => rows.map((row) => JSON.stringify(row) + "\n").join("");

function toLabel(value: string): Label {
  if (!Object.hasOwn(LABEL_GRADES, value)) throw new Error(`Unknown label: "${value}"`);
  return value as Label;
}

const [productText, queryText, labelText] = await Promise.all([
  read("product.csv"),
  read("query.csv"),
  read("label.csv"),
]).catch((error: unknown) => {
  throw new Error("Raw data not found. Run `pnpm data:download` first.", { cause: error });
});

const products = parseTsv(productText, [
  "product_id",
  "product_name",
  "product_class",
  "category hierarchy",
  "product_description",
  "product_features",
  "rating_count",
  "average_rating",
  "review_count",
])
  .map(toProduct)
  .filter((p) => SCOPE.every((part, i) => p.category_path[i] === part));
const inScope = new Set(products.map((p) => p.id));

const allLabels = parseTsv(labelText, ["id", "query_id", "product_id", "label"]).map((row) => ({
  query_id: Number(row.query_id),
  product_id: Number(row.product_id),
  label: toLabel(row.label),
}));
const { labels, duplicatePairs, conflictingPairs } = dedupeLabels(allLabels);

const exact = new Map<number, { total: number; inScope: number }>();
for (const { query_id, product_id, label } of labels) {
  if (label !== "Exact") continue;
  const count = exact.get(query_id) ?? { total: 0, inScope: 0 };
  count.total += 1;
  if (inScope.has(product_id)) count.inScope += 1;
  exact.set(query_id, count);
}

const queries = parseTsv(queryText, ["query_id", "query", "query_class"]).flatMap((row) => {
  const query_id = Number(row.query_id);
  const count = exact.get(query_id);
  if (!count || count.inScope / count.total < MIN_EXACT_SHARE) return [];
  return [
    {
      query_id,
      query: row.query,
      query_class: row.query_class || null,
      exact_in_scope: count.inScope,
      exact_total: count.total,
    },
  ];
});
const queryIds = new Set(queries.map((q) => q.query_id));
const evalLabels = labels.filter((l) => queryIds.has(l.query_id) && inScope.has(l.product_id));

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const share = (n: number, total: number) => `${n} (${((100 * n) / total).toFixed(1)}%)`;
const missing = (test: (p: Product) => boolean) =>
  share(products.filter(test).length, products.length);
const exactInScope = sum(queries.map((q) => q.exact_in_scope));
const byLabel = (label: Label) => evalLabels.filter((l) => l.label === label).length;

const report = `# Data report

Scope: ${SCOPE.join(" / ")}

| Measure | Count |
|---|---|
| Products | ${products.length} |
| Eval queries | ${queries.length} |
| Their Exact labels inside scope | ${share(exactInScope, sum(queries.map((q) => q.exact_total)))} |
| Eval labels (Exact / Partial / Irrelevant) | ${byLabel("Exact")} / ${byLabel("Partial")} / ${byLabel("Irrelevant")} |
| Duplicate label pairs, whole dataset | ${duplicatePairs} (${conflictingPairs} conflicting) |

## Missing values in scope

| Field | Products without it |
|---|---|
| Class | ${missing((p) => p.classes.length === 0)} |
| Description | ${missing((p) => p.description === null)} |
| Average rating | ${missing((p) => p.average_rating === null)} |
| Width | ${missing((p) => p.width_in === null)} |
| Depth | ${missing((p) => p.depth_in === null)} |
| Height | ${missing((p) => p.height_in === null)} |
`;

await mkdir(PROCESSED_DIR, { recursive: true });
await Promise.all([
  write("products.jsonl", jsonl(products)),
  write("queries.jsonl", jsonl(queries)),
  write("labels.jsonl", jsonl(evalLabels)),
  write("report.md", report),
]);
console.log(report);
