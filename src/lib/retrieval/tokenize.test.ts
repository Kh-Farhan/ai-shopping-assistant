import { describe, expect, it } from 'vitest'
import { getTokens } from './tokenize.ts'

describe('getTokens', () => {
  // it.each runs the same test once per row, so a new example is just a new row.
  // %j prints the row's values in the test name, which shows which row failed.
  // toEqual compares the contents of two arrays. toBe would fail here, because it asks
  // whether they are the very same array in memory.
  it.each([
    ['Cabinets / Chests', ['cabinet', 'chest']],
    ['cabinets/chests', ['cabinet', 'chest']],
    ["33 '' wide", ['33', 'wide']],
    ['stain-resistant', ['stain', 'resistant']],
  ])('turns %j into %j', (productStr, expected) => {
    expect(getTokens({ productStr })).toEqual(expected)
  })

  // BM25 counts how often a word appears, so repeats must survive.
  it('keeps repeated words', () => {
    expect(getTokens({ productStr: 'chair chairs' })).toEqual(['chair', 'chair'])
  })

  // Real catalog text: the lone "s" becomes "" once its final s is removed. This is the
  // bug that affected 1,478 products, kept here so it cannot come back unnoticed.
  it('drops a token that is only an s', () => {
    expect(getTokens({ productStr: 'there ’ s a chair' })).toEqual(['there', 'a', 'chair'])
  })

  // Text with no words at all gives an empty list, not a list holding an empty string.
  it.each(['', '   ', " / '' - "])('returns no tokens for %j', (productStr) => {
    expect(getTokens({ productStr })).toEqual([])
  })

  // The golden rule: a shopper's spelling and the catalog's spelling give the same tokens.
  it('gives a search and a product the same tokens', () => {
    expect(getTokens({ productStr: 'Mid Century Sofas' })).toEqual(getTokens({ productStr: 'mid-century sofa' }))
  })
})
