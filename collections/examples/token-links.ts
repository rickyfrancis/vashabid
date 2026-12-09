import type { FieldAccess, JSONField } from 'payload'

/** Written by the Wörter import and by the relink on save, never typed. */
const writtenByImportAndRelink: FieldAccess = () => false

/**
 * Each word of the German sentence linked to its list word (#24): its span
 * in the sentence and the stored id of the word, or none. One JSON value per
 * example (about ten tokens each, 133k examples). Read-only.
 */
export const tokenLinksField: JSONField = {
  name: 'tokenLinks',
  type: 'json',
  access: { create: writtenByImportAndRelink, update: writtenByImportAndRelink },
  admin: {
    description:
      'Each word of the German sentence linked to its word page: made by the Wörter import, and again from the stored words when an editor changes the sentence.',
    readOnly: true,
  },
  label: 'Token links',
  typescriptSchema: [
    () => ({
      items: {
        additionalProperties: false,
        properties: {
          end: { type: 'number' },
          start: { type: 'number' },
          word: { type: ['number', 'null'] },
        },
        required: ['start', 'end', 'word'],
        type: 'object',
      },
      type: 'array',
    }),
  ],
}
