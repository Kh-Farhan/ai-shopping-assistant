import postgres from "postgres";

let client: postgres.Sql | undefined;

/** Connects on first use, so importing this file (e.g. during a build) needs no database. */
export function db(): postgres.Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See the Setup section in README.md.");
    // prepare: false keeps this working behind a transaction-mode pooler such as Neon's.
    client = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
  }
  return client;
}
