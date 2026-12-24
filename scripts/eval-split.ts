// Writes evals/splits/living_room.json. Decision 4 in PLAN.md: 20 dev, 37 test, seed 42.
// The split is frozen once written: if it would change, this script stops instead.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PROCESSED_DIR, SPLIT_FILE } from "./lib/paths.ts";
import { splitQueries, type SplitQuery } from "./lib/split.ts";

const DEV_SIZE = 20;
const SEED = 42;

const text = await readFile(join(PROCESSED_DIR, "queries.jsonl"), "utf8").catch(
  (error: unknown) => {
    throw new Error("No processed data. Run `pnpm data:prepare` first.", { cause: error });
  },
);
const queries = text
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as SplitQuery);

const split = splitQueries(queries, DEV_SIZE, SEED);
const output =
  JSON.stringify({ seed: SEED, stratified_by: "query_class", ...split }, null, 2) + "\n";

const existing = await readFile(SPLIT_FILE, "utf8").catch(() => null);
if (
  existing !== null &&
  JSON.stringify(JSON.parse(existing)) !== JSON.stringify(JSON.parse(output))
) {
  throw new Error(
    `${SPLIT_FILE} exists and would change, which makes earlier results incomparable. ` +
      "Delete it first if you really want a new split.",
  );
}
await mkdir(dirname(SPLIT_FILE), { recursive: true });
await writeFile(SPLIT_FILE, output);
console.log(`${split.dev.length} dev, ${split.test.length} test queries in ${SPLIT_FILE}`);
