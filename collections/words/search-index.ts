import type { CollectionBeforeChangeHook, Field } from 'payload'

import { wordSearchIndex, type WordSearchSource } from '../../src/features/search/word-search-index'

const keys = (name: string, description: string): Field => ({
  name,
  type: 'array',
  admin: { description },
  fields: [{ name: 'key', type: 'text', index: true, required: true }],
})

/**
 * Every spelling search finds the word by, folded like learner input. Derived
 * from the word's own fields on every save (`keepSearchIndex`), never typed,
 * not imported and so not part of the fingerprint; hidden in the admin.
 */
export const searchIndexField: Field = {
  name: 'searchIndex',
  type: 'group',
  admin: { hidden: true },
  fields: [
    keys('headwords', 'The headword and the lemma.'),
    keys('forms', 'Case forms, declension, comparison and conjugation.'),
    keys('meanings', 'English and approved Bangla terms, whole and word by word.'),
  ],
}

type Data = Record<string, unknown>

const isGroup = (value: unknown): value is Data =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** The word as it will be stored: a partial update keeps the fields it omits. */
function savedWord(data: Data, originalDoc: Data = {}): Data {
  const saved: Data = { ...originalDoc }
  for (const [key, value] of Object.entries(data)) {
    saved[key] = isGroup(value) && isGroup(originalDoc[key]) ? { ...originalDoc[key], ...value } : value
  }
  return saved
}

/**
 * Derives the search index on every save, by an editor or the Wörter import,
 * so a changed form or meaning is found at once.
 */
export const keepSearchIndex: CollectionBeforeChangeHook = ({ data, originalDoc }) => ({
  ...data,
  searchIndex: wordSearchIndex(savedWord(data, originalDoc) as WordSearchSource),
})
