// Loads data/processed/products.jsonl into Postgres. Safe to re-run: existing products
// are updated in place, and doc_text, doc_version and embeddings are left alone.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { db } from "../src/lib/db/client.ts";
import { PROCESSED_DIR } from "./lib/paths.ts";
import type { Product } from "./lib/wands.ts";

const BATCH_SIZE = 500;

const text = await readFile(join(PROCESSED_DIR, "products.jsonl"), "utf8").catch(
  (error: unknown) => {
    throw new Error("No processed data. Run `pnpm data:prepare` first.", { cause: error });
  },
);
const products = text
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Product);

const sql = db();
try {
  await sql.begin(async (tx) => {
    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      await tx`
        insert into products (
          id, name, classes, category_path, description, features,
          width_in, depth_in, height_in, rating_count, average_rating, review_count
        )
        select * from jsonb_to_recordset(${tx.json(products.slice(i, i + BATCH_SIZE))}) as p (
          id integer, name text, classes text[], category_path text[], description text,
          features jsonb, width_in double precision, depth_in double precision,
          height_in double precision, rating_count integer, average_rating double precision,
          review_count integer
        )
        on conflict (id) do update set
          name = excluded.name,
          classes = excluded.classes,
          category_path = excluded.category_path,
          description = excluded.description,
          features = excluded.features,
          width_in = excluded.width_in,
          depth_in = excluded.depth_in,
          height_in = excluded.height_in,
          rating_count = excluded.rating_count,
          average_rating = excluded.average_rating,
          review_count = excluded.review_count`;
    }
  });
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from products`;
  console.log(`Loaded ${products.length} products (${count} in the table)`);
} finally {
  await sql.end();
}
