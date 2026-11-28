import type { CollectionSlug, Where } from 'payload'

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

/**
 * A stand-in for `findPublished` over in-memory documents: it applies the
 * `where` (equals, in, contains, exists, and, or, paths into arrays) and
 * only published documents, like `findPublished`, and paginates like
 * Payload. `select` and `sort` are ignored: search orders its own results.
 */
export function createInMemoryFind(collections: Partial<Record<CollectionSlug, object[]>>) {
  return async (
    collection: CollectionSlug,
    options: { limit?: number; page?: number; pagination?: boolean; where?: Where } = {},
  ) => {
    const all = ((collections[collection] ?? []) as Doc[]).filter(
      (doc) => doc._status === 'published' && matchesWhere(doc, options.where),
    )
    const limit = options.pagination === false ? Math.max(all.length, 1) : (options.limit ?? 10)
    const page = options.page ?? 1
    const totalPages = Math.max(1, Math.ceil(all.length / limit))
    return {
      docs: all.slice((page - 1) * limit, page * limit).map((doc) => structuredClone(doc)),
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
