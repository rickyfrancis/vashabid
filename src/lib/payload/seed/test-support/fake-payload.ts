import type { CollectionConfig, Field, Payload } from 'payload'
import { vi } from 'vitest'

import { ImportRuns } from '../../../../../collections/ImportRuns'

/**
 * The seed tests' fake Payload, shared: an in-memory store per collection
 * with `find`, `create`, `update` and `delete` spies. It understands the small
 * subset of `where` the seed and the Wörter import use (`equals`, `in`,
 * `exists`, `and`) and paginates like Payload.
 *
 * Collections named in `versioned` behave like Payload's drafts-enabled
 * collections: every create and update writes a version row; an update with
 * `draft: true` writes only the version (the stored document stays as
 * published); an update merges onto the latest version, draft or not; and a
 * `find` with `draft: true` reads the latest versions. An update merges groups
 * field by field, as Payload keeps the stored values a partial update omits.
 */
type Select = { [field: string]: boolean | Select }

/**
 * A document as Payload's `select` returns it: with any field `true` (or a
 * nested selection) only those fields, nested into groups and every row of
 * an array; with only `false` every field but those. A field a query doesn't
 * select is not there, so a read that leaves out a field it needs fails here
 * as it does on Postgres.
 */
function selected(value: unknown, select: Select | undefined): unknown {
  if (!select || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((row) => selected(row, select))
  const doc = value as Record<string, unknown>
  const including = Object.values(select).some((entry) => entry !== false)
  if (!including) {
    return Object.fromEntries(Object.entries(doc).filter(([field]) => select[field] !== false))
  }
  return Object.fromEntries(
    Object.entries(select)
      .filter(([field, entry]) => entry !== false && field in doc)
      .map(([field, entry]) => [field, entry === true ? doc[field] : selected(doc[field], entry)]),
  )
}

/** Postgres's limit on the bind parameters of one statement. */
export const POSTGRES_BIND_PARAMETER_LIMIT = 65_535

/**
 * Payload's Postgres adapter writes the rows of an array field in one INSERT
 * (`insertArrays`): one bind parameter per column per row, the columns being
 * the row's own fields (relationships go to the rels table) plus `id`,
 * `_order` and `_parent_id`. Over Postgres's limit the write fails, as it
 * does on a real database. Modelled for the collections whose array fields
 * can grow with the data: the import run.
 */
function checkArrayInserts(config: CollectionConfig | undefined, data: Record<string, unknown>): void {
  for (const field of (config?.fields ?? []) as Field[]) {
    if (field.type !== 'array') continue
    const rows = data[field.name]
    if (!Array.isArray(rows)) continue
    const columns = field.fields.filter((sub) => sub.type !== 'relationship').length + 3
    const parameters = rows.length * columns
    if (parameters > POSTGRES_BIND_PARAMETER_LIMIT) {
      throw new Error(
        `bind message has ${parameters % (POSTGRES_BIND_PARAMETER_LIMIT + 1)} parameter formats but 0 parameters`,
      )
    }
  }
}

/** Every array row (an object in an array) written straight to the database needs its id. */
function checkArrayRowIDs(value: unknown): void {
  if (Array.isArray(value)) {
    for (const row of value) {
      if (isPlainObject(row) && (typeof row.id !== 'string' || row.id === '')) {
        throw new Error('null value in column "id" violates not-null constraint')
      }
      checkArrayRowIDs(row)
    }
  } else if (isPlainObject(value)) {
    for (const nested of Object.values(value)) checkArrayRowIDs(nested)
  }
}

const modelledCollections: Record<string, CollectionConfig> = { [ImportRuns.slug]: ImportRuns }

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

export interface StoredVersion {
  parent: number
  version: StoredDoc
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Payload's partial-update merge: groups field by field, arrays replaced. */
function mergeUpdate(
  stored: Record<string, unknown>,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...stored }
  for (const [key, value] of Object.entries(data)) {
    merged[key] =
      isPlainObject(value) && isPlainObject(stored[key])
        ? mergeUpdate(stored[key], value)
        : value
  }
  return merged
}

export function createFakePayload(
  initial: Record<string, StoredDoc[]> = {},
  { versioned = [] }: { versioned?: readonly string[] } = {},
) {
  const store = new Map<string, Map<number, StoredDoc>>()
  const versionStore = new Map<string, StoredVersion[]>()
  let nextID = 1000

  function collectionVersions(collection: string): StoredVersion[] {
    let versions = versionStore.get(collection)
    if (!versions) {
      versions = []
      versionStore.set(collection, versions)
    }
    return versions
  }

  function latest(collection: string, doc: StoredDoc): StoredDoc {
    if (!versioned.includes(collection)) return doc
    const versions = collectionVersions(collection).filter(
      (version) => version.parent === doc.id,
    )
    return versions.at(-1)?.version ?? doc
  }

  function writeVersion(collection: string, doc: StoredDoc): void {
    if (versioned.includes(collection)) {
      collectionVersions(collection).push({ parent: doc.id, version: structuredClone(doc) })
    }
  }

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
      draft = false,
      limit = 10,
      page = 1,
      pagination = true,
      select,
      where,
    }: {
      collection: string
      draft?: boolean
      limit?: number
      page?: number
      pagination?: boolean
      select?: Select
      where?: Where
    }) => {
      const byID = (where?.id as Condition | undefined)?.equals
      const candidates =
        typeof byID === 'number'
          ? [collectionStore(collection).get(byID)].filter((doc) => doc !== undefined)
          : [...collectionStore(collection).values()]
      const all = candidates
        .map((doc) => (draft ? latest(collection, doc) : doc))
        .filter((doc) => matches(doc, where))
      const size = pagination === false || limit === 0 ? all.length || 1 : limit
      const totalPages = Math.max(1, Math.ceil(all.length / size))
      return {
        docs: all
          .slice((page - 1) * size, page * size)
          .map((doc) => ({ ...selected(structuredClone(doc), select), id: doc.id }) as StoredDoc),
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
      checkArrayInserts(modelledCollections[collection], data)
      const doc = { ...structuredClone(data), id: nextID++ } as StoredDoc
      collectionStore(collection).set(doc.id, doc)
      writeVersion(collection, doc)
      return structuredClone(doc)
    },
  )

  const update = vi.fn(
    async ({
      collection,
      data,
      draft = false,
      id,
    }: {
      collection: string
      data: Record<string, unknown>
      draft?: boolean
      id: number
    }) => {
      checkArrayInserts(modelledCollections[collection], data)
      const docs = collectionStore(collection)
      const previous = docs.get(id)
      if (!previous) throw new Error(`Missing fake ${collection} document: ${id}`)
      const isVersioned = versioned.includes(collection)
      const doc = {
        ...mergeUpdate(latest(collection, previous), structuredClone(data)),
        ...(isVersioned ? { _status: draft ? 'draft' : 'published' } : {}),
        id,
      } as StoredDoc
      if (!(isVersioned && draft)) docs.set(id, doc)
      writeVersion(collection, doc)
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

  // Globals: one document per slug; an update merges like a collection's.
  const globalStore = new Map<string, Record<string, unknown>>()

  const findGlobal = vi.fn(async ({ slug }: { slug: string }) =>
    structuredClone(globalStore.get(slug) ?? { globalType: slug }),
  )

  const updateGlobal = vi.fn(
    async ({ data, slug }: { data: Record<string, unknown>; slug: string }) => {
      const doc = mergeUpdate(globalStore.get(slug) ?? { globalType: slug }, structuredClone(data))
      globalStore.set(slug, doc)
      return structuredClone(doc)
    },
  )

  /**
   * The database adapter's `updateOne`: writes the stored (published) document
   * directly, with no hooks and no version row, leaving a pending draft alone.
   * Without Payload's field hooks nothing gives an array row its id, and
   * Postgres refuses a row without one, as here.
   */
  const dbUpdateOne = vi.fn(
    async ({ collection, data, id }: { collection: string; data: Record<string, unknown>; id: number }) => {
      checkArrayRowIDs(data)
      const docs = collectionStore(collection)
      const previous = docs.get(id)
      if (!previous) throw new Error(`Missing fake ${collection} document: ${id}`)
      const doc = { ...mergeUpdate(previous, structuredClone(data)), id } as StoredDoc
      docs.set(id, doc)
      return structuredClone(doc)
    },
  )

  return {
    docs: (collection: string): StoredDoc[] => [...collectionStore(collection).values()],
    /** A global as stored, or undefined before its first write. */
    global: (slug: string): Record<string, unknown> | undefined => globalStore.get(slug),
    /** Replaces a stored global, as an edit outside the import would. */
    setGlobal: (slug: string, doc: Record<string, unknown>): void => {
      globalStore.set(slug, structuredClone(doc))
    },
    /** Version rows of a `versioned` collection, oldest first. */
    versions: (collection: string): StoredVersion[] => [...collectionVersions(collection)],
    payload: {
      create,
      db: { updateOne: dbUpdateOne },
      delete: remove,
      find,
      findGlobal,
      logger: { info: vi.fn(), warn: vi.fn() },
      update,
      updateGlobal,
    } as unknown as Payload,
    spies: { create, delete: remove, find, findGlobal, update, updateGlobal },
  }
}
