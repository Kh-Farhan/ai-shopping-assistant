// Applies db/migrations/*.sql in name order, each file once and in its own transaction.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { db } from "../src/lib/db/client.ts";
import { MIGRATIONS_DIR } from "./lib/paths.ts";

const sql = db();
try {
  await sql`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )`;
  const applied = new Set(
    (await sql<{ name: string }[]>`select name from schema_migrations`).map((row) => row.name),
  );
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const pending = files.filter((f) => !applied.has(f));
  for (const name of pending) {
    const migration = await readFile(join(MIGRATIONS_DIR, name), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(migration);
      await tx`insert into schema_migrations (name) values (${name})`;
    });
    console.log(`Applied ${name}`);
  }
  if (pending.length === 0) console.log("Database is up to date");
} finally {
  await sql.end();
}
