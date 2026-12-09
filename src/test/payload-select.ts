/** Payload's `select` for the in-memory fakes. */
export type Select = { [field: string]: boolean | Select }

/**
 * A document as Payload's `select` returns it: with any field `true` (or a
 * nested selection) only those fields, nested into groups and every row of
 * an array; with only `false` every field but those. A field a query doesn't
 * select is not there, so a read that leaves out a field it needs fails here
 * as it does on Postgres.
 */
export function selected(value: unknown, select: Select | undefined): unknown {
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
      .map(([field, entry]) => [field, entry === true ? doc[field] : selected(doc[field], entry as Select)]),
  )
}
