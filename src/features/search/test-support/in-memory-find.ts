import type { CollectionSlug, Where } from 'payload'

import { selected, type Select } from '@/test/payload-select'

type Doc = Record<string, unknown>

/**
 * The values at a dotted path, stepping into every row of an array on the
 * way (`searchIndex.forms.key` reaches each row's key), as Payload queries
 * a field inside an array.
 */
function valuesAt(doc: unknown, path: string[]): unknown[] {
  if (path.length === 0) return Array.isArray(doc) ? doc : [doc]
  if (Array.isArray(doc)) return doc.flatMap((row) => valuesAt(row, path))
  if (!doc || typeof doc !== 'object') return []
  const [key, ...rest] = path
  return valuesAt((doc as Doc)[key], rest)
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null
}

function matchesCondition(values: unknown[], condition: Record<string, unknown>): boolean {
  return Object.entries(condition).every(([operator, expected]) => {
    switch (operator) {
      case 'equals':
        return values.some((value) => value === expected)
      case 'in':
        return values.some((value) => (expected as unknown[]).includes(value))
      case 'not_in':
        return !values.some((value) => (expected as unknown[]).includes(value))
      case 'contains':
        // Postgres ILIKE '%value%'.
        return values.some(
          (value) =>
            typeof value === 'string' &&
            value.toLowerCase().includes(String(expected).toLowerCase()),
        )
      case 'exists':
        return values.some(present) === expected
      default:
        throw new Error(`The in-memory find does not support "${operator}"`)
    }
  })
}

export function matchesWhere(doc: Doc, where: undefined | Where): boolean {
  if (!where) return true
  return Object.entries(where).every(([field, condition]) => {
    if (field === 'and') return (condition as Where[]).every((nested) => matchesWhere(doc, nested))
    if (field === 'or') return (condition as Where[]).some((nested) => matchesWhere(doc, nested))
    return matchesCondition(valuesAt(doc, field.split('.')), condition as Record<string, unknown>)
  })
}

type Sort = string | string[] | undefined

/** Postgres's order: ascending puts nulls last, descending first. */
function compareBy(sort: Sort) {
  const fields = sort === undefined ? [] : Array.isArray(sort) ? sort : [sort]
  return (left: Doc, right: Doc): number => {
    for (const field of fields) {
      const descending = field.startsWith('-')
      const path = (descending ? field.slice(1) : field).split('.')
      const [a] = valuesAt(left, path)
      const [b] = valuesAt(right, path)
      if (a === b) continue
      if (!present(a)) return descending ? -1 : 1
      if (!present(b)) return descending ? 1 : -1
      const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
      if (order !== 0) return descending ? -order : order
    }
    return 0
  }
}

/**
 * A stand-in for `findPublished` over in-memory documents: it applies the
 * `where` (equals, in, not_in, contains, exists, and, or, paths into
 * arrays) and only published documents, like `findPublished`, sorts like
 * Postgres and paginates like Payload. `select` is honoured, as Payload
 * does: a field a query doesn't select is not there.
 */
export function createInMemoryFind(
  collections: Partial<Record<CollectionSlug, object[]>>,
  /** False to find drafts too, as `payload.find` past the access does (the admin relink's lookup). */
  { onlyPublished = true }: { onlyPublished?: boolean } = {},
) {
  return async (
    collection: CollectionSlug,
    options: { limit?: number; page?: number; pagination?: boolean; select?: Select; sort?: Sort; where?: Where } = {},
  ) => {
    const all = ((collections[collection] ?? []) as Doc[])
      .filter((doc) => (!onlyPublished || doc._status === 'published') && matchesWhere(doc, options.where))
      .sort(compareBy(options.sort))
    const limit = options.pagination === false ? Math.max(all.length, 1) : (options.limit ?? 10)
    const page = options.page ?? 1
    const totalPages = Math.max(1, Math.ceil(all.length / limit))
    return {
      docs: all
        .slice((page - 1) * limit, page * limit)
        .map((doc) => ({ ...(selected(structuredClone(doc), options.select) as Doc), id: doc.id })),
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      limit,
      nextPage: page < totalPages ? page + 1 : null,
      page,
      pagingCounter: (page - 1) * limit + 1,
      prevPage: page > 1 ? page - 1 : null,
      totalDocs: all.length,
      totalPages,
    }
  }
}
