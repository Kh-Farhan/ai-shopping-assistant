// Pure parsing helpers for the WANDS dataset. No file or network access here,
// so everything in this file is easy to unit test (see wands.test.ts).

export const LABEL_GRADES = { Irrelevant: 0, Partial: 1, Exact: 2 } as const;
export type Label = keyof typeof LABEL_GRADES;

export type Product = {
  id: number;
  name: string;
  classes: string[];
  category_path: string[];
  description: string | null;
  features: Record<string, string[]>;
  width_in: number | null;
  depth_in: number | null;
  height_in: number | null;
  rating_count: number | null;
  average_rating: number | null;
  review_count: number | null;
};

export type LabelRow = { query_id: number; product_id: number; label: Label };

/** WANDS files are tab-separated, one record per line, with CSV-style quoting. */
export function parseTsv(text: string, expectedColumns: string[]): Record<string, string>[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const header = (lines.shift() ?? "").split("\t");
  if (header.join("\t") !== expectedColumns.join("\t")) {
    throw new Error(`Unexpected columns: ${header.join(", ")}`);
  }
  return lines.map((line, i) => {
    const cells = line.split("\t").map(unquote);
    if (cells.length !== header.length) {
      throw new Error(`Line ${i + 2}: expected ${header.length} cells, got ${cells.length}`);
    }
    return Object.fromEntries(header.map((name, c) => [name, cells[c]]));
  });
}

/** `"48"" sliding door"` becomes `48" sliding door`. */
function unquote(cell: string): string {
  if (cell.length < 2 || !cell.startsWith('"') || !cell.endsWith('"')) return cell;
  return cell.slice(1, -1).replaceAll('""', '"');
}

export function splitList(value: string, separator: string): string[] {
  return value
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Turns `color : gray|color : blue|seatheight:19` into
 * `{ color: ["gray", "blue"], seatheight: ["19"] }`.
 * Parts with no key or no value carry no usable information and are dropped.
 */
export function parseFeatures(raw: string): Record<string, string[]> {
  const features = new Map<string, Set<string>>();
  for (const part of raw.split("|")) {
    const colon = part.indexOf(":");
    if (colon === -1) continue;
    const key = part.slice(0, colon).trim();
    const value = part.slice(colon + 1).trim();
    if (!key || !value) continue;
    const values = features.get(key) ?? new Set<string>();
    values.add(value);
    features.set(key, values);
  }
  return Object.fromEntries([...features].map(([key, values]) => [key, [...values]]));
}

/**
 * Reads one overall dimension. WANDS states no unit; the values read as inches.
 * Some products list several sizes. We keep the largest, so a "fits in 60 inches"
 * filter never promises a fit that only the smallest variant delivers.
 * Zero means "unknown" in the source, so it becomes null.
 */
export function parseDimension(values: string[] | undefined): number | null {
  const numbers = (values ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return numbers.length > 0 ? Math.max(...numbers) : null;
}

export function parseNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Not a number: "${value}"`);
  return n;
}

export function toProduct(row: Record<string, string>): Product {
  const features = parseFeatures(row["product_features"]);
  return {
    id: Number(row["product_id"]),
    name: row["product_name"].trim(),
    classes: splitList(row["product_class"], "|"),
    category_path: splitList(row["category hierarchy"], " / "),
    description: row["product_description"].trim() || null,
    features,
    // Coffee tables and a few similar classes list a length and never a width.
    width_in: parseDimension(
      features["overallwidth-sidetoside"] ?? features["overalllength-endtoend"],
    ),
    depth_in: parseDimension(features["overalldepth-fronttoback"]),
    height_in: parseDimension(features["overallheight-toptobottom"]),
    rating_count: parseNumber(row["rating_count"]),
    average_rating: parseNumber(row["average_rating"]),
    review_count: parseNumber(row["review_count"]),
  };
}

/**
 * One label per (query, product) pair. When annotations conflict, the highest
 * grade wins. PROVISIONAL: decision 2 in PLAN.md, owner confirms at task 5.
 */
export function dedupeLabels(rows: LabelRow[]): {
  labels: LabelRow[];
  duplicatePairs: number;
  conflictingPairs: number;
} {
  const best = new Map<string, LabelRow>();
  const duplicated = new Set<string>();
  const conflicting = new Set<string>();
  for (const row of rows) {
    const key = `${row.query_id}:${row.product_id}`;
    const seen = best.get(key);
    if (!seen) {
      best.set(key, row);
      continue;
    }
    duplicated.add(key);
    if (seen.label !== row.label) conflicting.add(key);
    if (LABEL_GRADES[row.label] > LABEL_GRADES[seen.label]) best.set(key, row);
  }
  return {
    labels: [...best.values()],
    duplicatePairs: duplicated.size,
    conflictingPairs: conflicting.size,
  };
}
