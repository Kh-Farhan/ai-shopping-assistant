import { describe, expect, it } from "vitest";
import type { Product } from "../../../scripts/lib/wands.ts";
import { getProductString } from "./docText.ts";

// A "factory": returns a complete product, and each test overrides only the fields
// it cares about. That keeps the important detail of every test easy to see.
function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    name: "blue loveseat",
    classes: ["Sofas", "Sectionals"],
    category_path: ["Furniture", "Living Room Furniture"],
    description: "a small couch for two",
    features: {},
    width_in: null,
    depth_in: null,
    height_in: null,
    rating_count: null,
    average_rating: null,
    review_count: null,
    ...overrides,
  };
}

describe("getProductString", () => {
  // The basic promise: every field is searchable. toContain on a string checks for a
  // substring, so this test leaves the order and separators up to you.
  it("includes all four fields", () => {
    const text = getProductString({ product: makeProduct() });
    expect(text).toContain("blue loveseat");
    expect(text).toContain("Sofas");
    expect(text).toContain("Sectionals");
    expect(text).toContain("Living Room Furniture");
    expect(text).toContain("a small couch for two");
  });

  // 1,004 real products have no description. .not flips the matcher that follows it.
  it("does not write the word null for a missing description", () => {
    const text = getProductString({ product: makeProduct({ description: null }) });
    expect(text).not.toContain("null");
  });

  // With only a name, the name is all that should come out. toBe demands an exact
  // match, so any separator left behind by an empty field fails the test.
  it("leaves nothing behind for empty fields", () => {
    const product = makeProduct({ classes: [], category_path: [], description: null });
    expect(getProductString({ product })).toBe("blue loveseat");
  });

  // Splits the text on spaces, trims punctuation from the ends of each word, then
  // checks that words from neighbouring fields did not get glued together.
  it("keeps words from different fields apart", () => {
    const text = getProductString({ product: makeProduct() });
    const words = text.split(/\s+/).map((word) => word.replace(/^\W+|\W+$/g, ""));
    // On an array, toContain looks for one whole element, not a substring.
    expect(words).toContain("loveseat");
    expect(words).toContain("Sofas");
    expect(words).toContain("Sectionals");
  });
});
