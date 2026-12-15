import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type {
  CollectionSlug,
  DatabaseAdapterObj,
  FlattenedField,
  PaginatedDocs,
  SelectIncludeType,
  SelectType,
  TypeWithID,
  Where,
} from 'payload'

/** `where`, for these documents only. */
const among = (ids: (number | string)[], where: undefined | Where): Where => ({
  and: [{ id: { in: ids } }, ...(where ? [where] : [])],
})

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

interface PagedQuery {
  limit?: number
  page?: number
  pagination?: boolean
  select?: SelectType
  where?: Where
}

const isLate = ({ limit, page }: PagedQuery): boolean => Boolean(limit) && page !== undefined && page > 1

/** The page of a query: its ids first, then those documents. */
async function readByID<Query extends PagedQuery, Doc>(
  query: Query,
  readIDs: (query: Query) => Promise<PaginatedDocs<unknown>>,
  readDocs: (query: Query) => Promise<PaginatedDocs<Doc>>,
): Promise<PaginatedDocs<Doc>> {
  const page = await readIDs(query)
  const ids = (page.docs as TypeWithID[]).map(({ id }) => id)
  if (ids.length === 0) return { ...page, docs: [] }
  const { docs } = await readDocs({ ...query, limit: 0, page: 1, pagination: false, where: among(ids, query.where) })
  return { ...page, docs }
}

export function withPagesReadByID(database: DatabaseAdapterObj<PostgresAdapter>): DatabaseAdapterObj<PostgresAdapter> {
  return {
    ...database,
    init: (args) => {
      const adapter = database.init(args)
      const find = adapter.find.bind(adapter)
      const findVersions = adapter.findVersions.bind(adapter)
      const queryDrafts = adapter.queryDrafts.bind(adapter)

      const groupsOf = (collection: CollectionSlug) =>
        emptyGroups(adapter.payload.collections[collection].config.flattenedFields)
      const onlyIDs = (collection: CollectionSlug) => ({ ...groupsOf(collection), id: true as const })
      const onlyVersionIDs = (collection: CollectionSlug) => ({ id: true as const, version: groupsOf(collection) })

      adapter.find = (async (query: Parameters<typeof find>[0]) =>
        isLate(query)
          ? readByID(query, (step) => find({ ...step, select: onlyIDs(query.collection) }), find)
          : find(query)) as typeof find

      adapter.findVersions = (async (query: Parameters<typeof findVersions>[0]) =>
        isLate(query)
          ? readByID(query, (step) => findVersions({ ...step, select: onlyVersionIDs(query.collection) }), findVersions)
          : findVersions(query)) as typeof findVersions

      // A list with its drafts is the list of the latest versions, and `queryDrafts` says only which document each is.
      adapter.queryDrafts = (async (query: Parameters<typeof queryDrafts>[0]) =>
        isLate(query)
          ? readByID(
              query,
              ({ joins: _, where, ...step }) =>
                findVersions({
                  ...step,
                  select: onlyVersionIDs(query.collection),
                  where: { and: [{ latest: { equals: true } }, ...(where ? [where] : [])] },
                }),
              queryDrafts,
            )
          : queryDrafts(query)) as typeof queryDrafts

      return adapter
    },
  }
}
