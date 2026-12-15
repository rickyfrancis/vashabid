import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type { DatabaseAdapterObj, FlattenedField, SelectIncludeType, TypeWithID, Where } from 'payload'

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

export function withPagesReadByID(database: DatabaseAdapterObj<PostgresAdapter>): DatabaseAdapterObj<PostgresAdapter> {
  return {
    ...database,
    init: (args) => {
      const adapter = database.init(args)
      const { find } = adapter

      adapter.find = async function (this: PostgresAdapter, query) {
        if (!query.limit || !query.page || query.page <= 1) return find.call(this, query)
        const { flattenedFields } = this.payload.collections[query.collection].config
        const page = await find.call(this, {
          ...query,
          joins: undefined,
          select: { ...emptyGroups(flattenedFields), id: true },
        })
        const ids = (page.docs as TypeWithID[]).map(({ id }) => id)
        if (ids.length === 0) return page
        const { docs } = await find.call(this, {
          ...query,
          limit: 0,
          page: 1,
          pagination: false,
          where: among(ids, query.where),
        })
        return { ...page, docs }
      } as typeof find

      return adapter
    },
  }
}
