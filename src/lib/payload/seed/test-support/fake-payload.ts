import type { Payload } from 'payload'
import { vi } from 'vitest'

/**
 * The seed tests' fake Payload, shared: an in-memory store per collection
 * with `find`, `create`, `update` and `delete` spies. It understands the small
 * subset of `where` the seed and the Wörter import use (`equals`, `in`,
 * `exists`, `and`) and paginates like Payload.
 */
export interface StoredDoc {
  [key: string]: unknown
  id: number
}

type Condition = { equals?: unknown; exists?: boolean; in?: unknown[] }
type Where = { [field: string]: Condition | Where[] | undefined; and?: Where[] }

function fieldValue(doc: StoredDoc, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)[key]
          : undefined,
      doc,
    )
}

function matchesValue(value: unknown, expected: unknown): boolean {
  return Array.isArray(value) ? value.includes(expected) : value === expected
}

function matches(doc: StoredDoc, where: undefined | Where): boolean {
  if (!where) return true
  return Object.entries(where).every(([field, condition]) => {
    if (field === 'and') {
      return (condition as Where[]).every((nested) => matches(doc, nested))
    }
    const value = fieldValue(doc, field)
    const { equals, exists, in: anyOf } = condition as Condition
    if (equals !== undefined && !matchesValue(value, equals)) return false
    if (anyOf !== undefined && !anyOf.some((entry) => matchesValue(value, entry))) {
      return false
    }
    if (exists !== undefined && (value !== undefined && value !== null) !== exists) {
      return false
    }
    return true
  })
}

export function createFakePayload(
  initial: Record<string, StoredDoc[]> = {},
) {
  const store = new Map<string, Map<number, StoredDoc>>()
  let nextID = 1000

  function collectionStore(collection: string): Map<number, StoredDoc> {
    let docs = store.get(collection)
    if (!docs) {
      docs = new Map()
      store.set(collection, docs)
    }
    return docs
  }

  for (const [collection, docs] of Object.entries(initial)) {
    for (const doc of docs) collectionStore(collection).set(doc.id, structuredClone(doc))
  }

  const find = vi.fn(
    async ({
      collection,
      limit = 10,
      page = 1,
      pagination = true,
      where,
    }: {
      collection: string
      limit?: number
      page?: number
      pagination?: boolean
      where?: Where
    }) => {
      const all = [...collectionStore(collection).values()].filter((doc) =>
        matches(doc, where),
      )
      const size = pagination === false || limit === 0 ? all.length || 1 : limit
      const totalPages = Math.max(1, Math.ceil(all.length / size))
      return {
        docs: all.slice((page - 1) * size, page * size).map((doc) => structuredClone(doc)),
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
        page,
        totalDocs: all.length,
        totalPages,
      }
    },
  )

  const create = vi.fn(
    async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
      const doc = { ...structuredClone(data), id: nextID++ } as StoredDoc
      collectionStore(collection).set(doc.id, doc)
      return structuredClone(doc)
    },
  )

  const update = vi.fn(
    async ({
      collection,
      data,
      id,
    }: {
      collection: string
      data: Record<string, unknown>
      id: number
    }) => {
      const docs = collectionStore(collection)
      const previous = docs.get(id)
      if (!previous) throw new Error(`Missing fake ${collection} document: ${id}`)
      const doc = { ...previous, ...structuredClone(data), id } as StoredDoc
      docs.set(id, doc)
      return structuredClone(doc)
    },
  )

  const remove = vi.fn(
    async ({ collection, where }: { collection: string; where?: Where }) => {
      const docs = collectionStore(collection)
      const removed = [...docs.values()].filter((doc) => matches(doc, where))
      for (const doc of removed) docs.delete(doc.id)
      return { docs: removed.map((doc) => structuredClone(doc)), errors: [] }
    },
  )

  return {
    docs: (collection: string): StoredDoc[] => [...collectionStore(collection).values()],
    payload: {
      create,
      delete: remove,
      find,
      logger: { info: vi.fn(), warn: vi.fn() },
      update,
    } as unknown as Payload,
    spies: { create, delete: remove, find, update },
  }
}
