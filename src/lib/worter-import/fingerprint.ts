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
