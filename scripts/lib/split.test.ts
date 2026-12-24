import { describe, expect, it } from "vitest";
import { splitQueries } from "./split.ts";

// 12 sofas, 6 chairs and 3 classes with a single query.
const queries = [
  ...Array.from({ length: 12 }, (_, i) => ({ query_id: i, query_class: "Sofas" })),
  ...Array.from({ length: 6 }, (_, i) => ({ query_id: 100 + i, query_class: "Chairs" })),
  { query_id: 200, query_class: "Rugs" },
  { query_id: 201, query_class: "Lamps" },
  { query_id: 202, query_class: null },
];

describe("splitQueries", () => {
  // The property the whole eval rests on: a query in both splits would let tuning
  // leak into the headline number, and a missing one would silently shrink the eval.
  it("puts every query in exactly one split, at the requested size", () => {
    const { dev, test } = splitQueries(queries, 7, 42);
    expect(dev).toHaveLength(7);
    const all = [...dev, ...test].sort((a, b) => a - b);
    expect(all).toEqual(queries.map((q) => q.query_id));
  });

  // A third of all queries go to dev, so about a third of each class should too.
  it("spreads each class over both splits", () => {
    const { dev } = splitQueries(queries, 7, 42);
    expect(dev.filter((id) => id < 100)).toHaveLength(4);
    expect(dev.filter((id) => id >= 100 && id < 200)).toHaveLength(2);
  });

  // Results are only comparable across versions if the split never moves. The input
  // order is reversed to prove the split does not depend on it.
  it("gives the same split for the same seed, whatever the input order", () => {
    expect(splitQueries(queries.toReversed(), 7, 42)).toEqual(splitQueries(queries, 7, 42));
  });

  // .not inverts any matcher. Without this test, ignoring the seed would go unnoticed.
  it("gives a different split for a different seed", () => {
    expect(splitQueries(queries, 7, 1)).not.toEqual(splitQueries(queries, 7, 42));
  });
});
