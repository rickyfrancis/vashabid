import { createHash } from 'node:crypto'

/**
 * The fingerprint of the values the Wörter import wrote on a document: a
 * SHA-256 of their serialisation. A document whose imported fields no longer
 * hash to its stored fingerprint is an edited document.
 */
export function importFingerprint(values: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}
