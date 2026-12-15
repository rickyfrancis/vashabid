import type { CollectionBeforeValidateHook, FieldHook } from 'payload'
import { ValidationError } from 'payload'

import { hookText } from '../../src/features/memory-hooks/limits'

/** Stores a keyword or scene trimmed, before its length is checked; nothing left is no text. */
export const trimHookText: FieldHook = ({ value }) => (value === undefined ? undefined : hookText(value))

const idOf = (value: unknown) => (value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value)

/**
 * A learner's hook is on a word of their vocabulary, known and retired words
 * included. Checked when the hook gets its learner and word; a word that
 * leaves the vocabulary later keeps its hook.
 */
export const requireVocabularyWord: CollectionBeforeValidateHook = async ({ data, originalDoc, req }) => {
  const learner = idOf(data?.learner ?? originalDoc?.learner)
  const word = idOf(data?.word ?? originalDoc?.word)
  // A missing one is refused by the required fields.
  if (!learner || !word) return data
  if (originalDoc && learner === idOf(originalDoc.learner) && word === idOf(originalDoc.word)) return data

  const { totalDocs } = await req.payload.count({
    collection: 'vocabulary',
    overrideAccess: true,
    req,
    where: { and: [{ learner: { equals: learner } }, { word: { equals: word } }] },
  })
  if (totalDocs === 0) {
    throw new ValidationError({
      collection: 'learner-hooks',
      errors: [{ message: 'This word is not in the vocabulary. Add it there first.', path: 'word' }],
      req,
    })
  }
  return data
}
