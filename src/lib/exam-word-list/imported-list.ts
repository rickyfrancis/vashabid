import type { ImportedCollection } from '../worter-import/imported-collection'
import type { ListEntry } from './list-file'

/**
 * How a list entry is stored, and how it takes part in the re-import rules
 * (ADR 0001, 0008): what the file says of it and the word it matched. A word
 * the Wörter import brings later is matched at the next import of the list.
 */

type Data = Record<string, unknown>

export interface ListEntryRow {
  entry: ListEntry
  importKey: string
  /** The id of the one active word the entry matched; null for none or more than one. */
  word: null | number
}

const relationID = (value: unknown) => (value !== null && typeof value === 'object' ? (value as Data).id : value)

const entryFields = ({ entry, word }: ListEntryRow) => ({
  lemma: entry.lemma,
  settledBy: entry.word,
  topics: entry.topics,
  word,
  wordType: entry.wordType,
})

export const listEntryTitle = (doc: Data): string => `${String(doc.lemma ?? '')} (${String(doc.wordType ?? '')})`

export const importedListEntries: ImportedCollection<ListEntryRow> = {
  collection: 'exam-list-entries',
  // Published as reviewed, like the exam tasks (ADR 0005, 0008).
  createData: (row) => ({ ...entryFields(row), _status: 'published', importKey: row.importKey, lifecycleStatus: 'active' }),
  importedValues: (source) => ({
    lemma: source.lemma ?? null,
    settledBy: source.settledBy || null,
    topics: Array.isArray(source.topics) ? source.topics : [],
    word: relationID(source.word) ?? null,
    wordType: source.wordType ?? null,
  }),
  title: listEntryTitle,
  updateData: entryFields,
}
