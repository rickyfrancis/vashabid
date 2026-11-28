import { createHash } from 'node:crypto'

/**
 * A canonical serialisation: object keys sorted, absent values as `null`,
 * lists in their order. jsonb does not keep key order, so a value read back
 * from Postgres must serialise the same as the value written.
 */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) return 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

/**
 * The fingerprint of the values the Wörter import wrote on a document: a
 * SHA-256 of their canonical serialisation. A document whose imported fields
 * no longer hash to its stored fingerprint is an edited document.
 */
export function importFingerprint(values: Record<string, unknown>): string {
  return createHash('sha256').update(canonicalJson(values)).digest('hex')
}

type Values = Record<string, unknown>

function isPlainObject(value: unknown): value is Values {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The imported fields a fingerprint covers, as the paths of the values it
 * hashed: a group's fields one by one (`measures.frequency`), so a field
 * added to a group later is a field of its own; a list or a plain value is
 * one field. Sorted.
 */
export function fingerprintFields(values: Values): string[] {
  const paths: string[] = []
  const walk = (value: Values, prefix: string) => {
    for (const [key, entry] of Object.entries(value)) {
      const path = `${prefix}${key}`
      if (isPlainObject(entry) && Object.keys(entry).length > 0) walk(entry, `${path}.`)
      else paths.push(path)
    }
  }
  walk(values, '')
  return paths.sort()
}

/** The values over the given fields only: the ones a fingerprint hashed. */
function valuesOver(values: Values, fields: readonly string[]): Values {
  const result: Values = {}
  for (const path of fields) {
    const keys = path.split('.')
    let source: unknown = values
    let target = result
    for (const [index, key] of keys.entries()) {
      // A field the values no longer have is left out, as it was not hashed.
      if (!isPlainObject(source) || !(key in source)) break
      source = source[key]
      if (index === keys.length - 1) target[key] = source
      else target = (target[key] ??= {}) as Values
    }
  }
  return result
}

/** Nothing in it: what a field the import never wrote holds on a stored document. */
function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '' || value === false) return true
  if (Array.isArray(value)) return value.length === 0
  if (isPlainObject(value)) return Object.values(value).every(isEmptyValue)
  return false
}

/**
 * Whether values are the ones a fingerprint was taken of: they hash to it
 * over the fields it covers, and every field it doesn't cover (one a later
 * version of the import added) is empty. So a stored document keeps its
 * fingerprint when the import gains a field, and an editor who fills that
 * field before the next import has still edited the document.
 */
export function matchesFingerprint(
  values: Values,
  fingerprint: string,
  fields: readonly string[],
): boolean {
  const covered = (path: string) =>
    fields.some((field) => path === field || path.startsWith(`${field}.`))
  if (importFingerprint(valuesOver(values, fields)) !== fingerprint) return false
  return fingerprintFields(values)
    .filter((path) => !covered(path))
    .every((path) => isEmptyValue(valueAt(values, path)))
}

function valueAt(values: Values, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((value, key) => (isPlainObject(value) ? value[key] : undefined), values)
}
