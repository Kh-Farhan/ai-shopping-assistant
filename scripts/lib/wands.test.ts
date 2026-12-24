import { describe, expect, it } from "vitest";
import { dedupeLabels, parseDimension, parseFeatures, parseTsv, toProduct } from "./wands.ts";

// describe() groups related tests; each it() is one behaviour, named as a sentence.

describe("parseTsv", () => {
  // Real WANDS queries contain inch marks, stored as doubled quotes. A plain
  // split on tabs would leave the extra quotes in the text we search.
  it("unescapes quoted cells", () => {
    const text = 'query_id\tquery\n1\t"48"" sliding door"\n';
    // toEqual compares contents. toBe would compare object identity and fail here.
    expect(parseTsv(text, ["query_id", "query"])).toEqual([
      { query_id: "1", query: '48" sliding door' },
    ]);
  });

  // Failing loudly beats silently shifting every value one column over.
  // toThrow needs a function, so Vitest can call it and catch the error itself.
  it("rejects unexpected columns and short rows", () => {
    expect(() => parseTsv("a\tb\n1\t2", ["a", "c"])).toThrow("Unexpected columns");
    expect(() => parseTsv("a\tb\n1", ["a", "b"])).toThrow("Line 2");
  });
});

describe("parseFeatures", () => {
  // Covers the source's messiness in one string: both spacing styles, a repeated
  // key, an exact duplicate, an empty key, an empty value, and no colon at all.
  it("normalizes spacing, collects repeated keys and drops unusable parts", () => {
    const raw = "color : gray|color:blue|color : gray|seatheight:19| : no|depth:|junk";
    expect(parseFeatures(raw)).toEqual({ color: ["gray", "blue"], seatheight: ["19"] });
  });

  it("keeps colons that belong to the value", () => {
    expect(parseFeatures("ratio:16:9")).toEqual({ ratio: ["16:9"] });
  });
});

describe("parseDimension", () => {
  // it.each runs the same test body once per row: [input, expected].
  it.each([
    [["32.5"], 32.5],
    [["30", "72"], 72],
    [["0"], null],
    [undefined, null],
  ])("reads %j as %j", (values, expected) => {
    expect(parseDimension(values)).toBe(expected);
  });
});

describe("toProduct", () => {
  // Missing ratings must become null, not 0: "no reviews" is not "rated zero".
  it("turns empty source fields into null or an empty list", () => {
    const product = toProduct({
      product_id: "7",
      product_name: "sofa",
      product_class: "Sofas|Sectionals",
      "category hierarchy": "",
      product_description: "",
      product_features: "",
      rating_count: "",
      average_rating: "",
      review_count: "",
    });
    // toMatchObject checks only the listed fields and ignores the rest.
    expect(product).toMatchObject({
      id: 7,
      classes: ["Sofas", "Sectionals"],
      category_path: [],
      description: null,
      average_rating: null,
    });
  });
});

describe("toProduct width", () => {
  // Coffee tables list a length instead of a width. Without the fallback, a
  // "fits in 50 inches" filter could never return one.
  it("uses the overall length when there is no overall width", () => {
    const row = {
      product_id: "8",
      product_name: "coffee table",
      product_class: "",
      "category hierarchy": "",
      product_description: "",
      product_features: "overalllength-endtoend:48",
      rating_count: "",
      average_rating: "",
      review_count: "",
    };
    expect(toProduct(row).width_in).toBe(48);
  });
});

describe("dedupeLabels", () => {
  // Pins provisional decision 2. If you choose another rule at task 5, this test
  // should fail first, and then be updated together with the code.
  it("keeps the highest grade whichever order the labels arrive in", () => {
    const partial = { query_id: 1, product_id: 2, label: "Partial" as const };
    const exact = { ...partial, label: "Exact" as const };
    const expected = { labels: [exact], duplicatePairs: 1, conflictingPairs: 1 };
    expect(dedupeLabels([partial, exact])).toEqual(expected);
    expect(dedupeLabels([exact, partial])).toEqual(expected);
  });

  it("does not count agreeing duplicates as conflicts", () => {
    const row = { query_id: 1, product_id: 2, label: "Partial" as const };
    expect(dedupeLabels([row, row])).toEqual({
      labels: [row],
      duplicatePairs: 1,
      conflictingPairs: 0,
    });
  });
});
