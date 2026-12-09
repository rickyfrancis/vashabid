import type { FieldAccess, JSONField } from 'payload'

/** A measured figure: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

/**
 * The forms Wörter saw the word in, in its corpora (lower-case): a measured
 * figure, read-only. The token linker (#24) and search link a sentence's
 * words by them.
 */
export const formsSeenField: JSONField = {
  name: 'formsSeen',
  type: 'json',
  access: { create: writtenByWorterImport, update: writtenByWorterImport },
  admin: {
    description: 'The forms Wörter saw the word in, in its corpora. Measured by Wörter; read-only.',
    readOnly: true,
  },
  label: 'Forms seen',
  typescriptSchema: [() => ({ items: { type: 'string' }, type: 'array' })],
}
