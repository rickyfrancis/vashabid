import type { Field, FieldAccess } from 'payload'

/** Measured figures: written only by the Wörter import (`overrideAccess`) and the relink on save. */
const writtenByWorterImport: FieldAccess = () => false

/** A sentence's i+1 score shared by examples and reading sentences (#34): its words that are not list words. */
export const unknownWordsField: Field = {
  name: 'unknownWords',
  type: 'number',
  access: { create: writtenByWorterImport, update: writtenByWorterImport },
  admin: { description: 'How many of the sentence’s words are not list words.', readOnly: true },
  label: 'Unknown words',
}
