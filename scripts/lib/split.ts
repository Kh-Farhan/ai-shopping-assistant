import { createHash } from 'node:crypto'

export type SplitQuery = { query_id: number; query_class: string | null }
export type Split = { dev: number[]; test: number[] }

/**
 * Splits queries into dev and test, spreading each class over both.
 *
 * 1. Shuffle in a fixed order that depends only on the seed and the query id.
 * 2. Put queries of the same class next to each other. A class with one query can't be
 *    in both splits, so all of those share one group.
 * 3. Walk the list and pick evenly spaced queries for dev. Because classes sit together,
 *    each one gives dev roughly its fair share.
 */
export function splitQueries(queries: SplitQuery[], devSize: number, seed: number): Split {
  if (devSize < 0 || devSize > queries.length) {
    throw new Error(`Cannot pick ${devSize} dev queries out of ${queries.length}`)
  }
  const classSizes = new Map<string | null, number>()
  for (const { query_class } of queries) {
    classSizes.set(query_class, (classSizes.get(query_class) ?? 0) + 1)
  }
  const ordered = queries
    .map(({ query_id, query_class }) => ({
      query_id,
      group: query_class !== null && classSizes.get(query_class)! > 1 ? query_class : '',
      order: createHash('sha256').update(`${seed}:${query_id}`).digest('hex'),
    }))
    .sort((a, b) => compare(a.group, b.group) || compare(a.order, b.order))

  const split: Split = { dev: [], test: [] }
  const devCountUpTo = (n: number) => Math.floor((n * devSize) / queries.length)
  ordered.forEach(({ query_id }, i) => {
    const isDev = devCountUpTo(i + 1) > devCountUpTo(i)
    split[isDev ? 'dev' : 'test'].push(query_id)
  })
  split.dev.sort((a, b) => a - b)
  split.test.sort((a, b) => a - b)
  return split
}

function compare(a: string, b: string): number {
  return (
    a < b ? -1
    : a > b ? 1
    : 0
  )
}
