import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type {
  CollectionSlug,
  DatabaseAdapterObj,
  FlattenedField,
  PaginatedDocs,
  SelectIncludeType,
  SelectType,
  Sort,
  Where,
} from 'payload'

/** What the reads of a page have in common. */
interface PageQuery {
  limit?: number
  page?: number
  pagination?: boolean
  select?: SelectType
  sort?: Sort
  where?: Where
}

type Read<Query, Doc> = (query: Query) => Promise<PaginatedDocs<Doc>>
type ID = number | string

const both = (condition: Where, where: undefined | Where): Where => ({ and: [condition, ...(where ? [where] : [])] })

/**
 * Selects nothing of the groups among these fields. A group the select leaves out is not enough: the adapter then
 * still reads the group's lists.
 */
function emptyGroups(fields: FlattenedField[]): SelectIncludeType {
  return Object.fromEntries(
    fields.flatMap((field) =>
      field.type === 'group' || field.type === 'tab' ? [[field.name, emptyGroups(field.flattenedFields)]] : [],
    ),
  )
}

/**
 * The sort of a page, with the id to decide between documents it leaves undecided: one page's read and the next one's
 * must agree on the order. The newest first comes before it, as the adapter itself adds that to every sort (and
 * leaves out a field the collection does not have).
 */
function decided(sort: null | Sort | undefined): string[] {
  const fields = [sort || []].flat()
  const has = (name: string) => fields.some((field) => field.replace(/^-/, '') === name)
  return [...fields, ...(has('createdAt') ? [] : ['-createdAt']), ...(has('id') ? [] : ['-id'])]
}

/**
 * Reads the first page of a query as it is, and a later one by its ids: `readIDs` gives the page with each document's
 * id alone (`key` is the id `read` gives it), then `read` those documents. The query's conditions hold for both, so
 * a document that changes in between is never shown against them.
 */
async function readPage<Query extends PageQuery, Doc>(
  query: Query,
  read: Read<Query, Doc>,
  readIDs: Read<Query, unknown>,
  key: 'id' | 'parent' = 'id',
): Promise<PaginatedDocs<Doc>> {
  if (!query.page || query.page <= 1) return read(query)
  const page = await readIDs(query)
  const found = page.docs as Record<'id' | 'parent', ID>[]
  if (found.length === 0) return { ...page, docs: [] }
  const { docs } = await read({
    ...query,
    limit: 0,
    page: 1,
    pagination: false,
    where: both({ id: { in: found.map(({ id }) => id) } }, query.where),
  })
  const place = new Map(found.map((document, index) => [document[key], index]))
  const placeOf = (document: Doc) => place.get((document as { id: ID }).id) ?? found.length
  return { ...page, docs: docs.sort((a, b) => placeOf(a) - placeOf(b)) }
}

/**
 * The database adapter, with every page of a list read as fast as the first.
 *
 * Payload's adapter reads a page in one query with an `OFFSET`, and Postgres then builds the documents it skips too,
 * with a subquery for each of their lists (a word has over twenty). Reading the ids of the page first skips ids only.
 * It wraps the adapter's reads of a list (documents, versions, the latest drafts), so the site, the admin and the API
 * all have it; a read without a limit stays as it is.
 */
export function withPagesReadByID(database: DatabaseAdapterObj<PostgresAdapter>): DatabaseAdapterObj<PostgresAdapter> {
  return {
    ...database,
    init: (args) => {
      const adapter = database.init(args)
      const find = adapter.find.bind(adapter)
      const findVersions = adapter.findVersions.bind(adapter)
      const queryDrafts = adapter.queryDrafts.bind(adapter)
      const configOf = (collection: CollectionSlug) => adapter.payload.collections[collection].config
      const noGroups = (collection: CollectionSlug) => emptyGroups(configOf(collection).flattenedFields)

      adapter.find = (async (query: Parameters<typeof find>[0]) => {
        if (!query.limit) return find(query)
        const { collection } = query
        const sort = decided(query.sort ?? configOf(collection).defaultSort)
        return readPage({ ...query, sort }, find, (page) =>
          find({ ...page, select: { ...noGroups(collection), id: true } }),
        )
      }) as typeof find

      adapter.findVersions = (async (query: Parameters<typeof findVersions>[0]) => {
        if (!query.limit) return findVersions(query)
        const { collection } = query
        const sort = decided(query.sort ?? configOf(collection).defaultSort)
        return readPage({ ...query, sort }, findVersions, (page) =>
          findVersions({ ...page, select: { id: true, version: noGroups(collection) } }),
        )
      }) as typeof findVersions

      // A list with its drafts holds the latest version of each document, under the document's id.
      adapter.queryDrafts = (async (query: Parameters<typeof queryDrafts>[0]) => {
        if (!query.limit) return queryDrafts(query)
        const { collection, locale, req } = query
        const readIDs: Read<PageQuery, unknown> = ({ limit, page, pagination, sort, where }) =>
          findVersions({
            collection,
            limit,
            locale,
            page,
            pagination,
            req,
            select: { id: true, parent: true, version: noGroups(collection) },
            sort,
            where: both({ latest: { equals: true } }, where),
          })
        return readPage({ ...query, sort: decided(query.sort) }, queryDrafts, readIDs, 'parent')
      }) as typeof queryDrafts

      return adapter
    },
  }
}
