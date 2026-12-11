import type { DatabaseSync } from 'node:sqlite'

import type { ImportedCollection, ImportReferences } from './imported-collection'

/**
 * A false friend as the Wörter import writes it (#33): a German word that
 * looks like an English one but means something else (*also* = so, not
 * "also").
 */
export interface PreparedFalseFriend {
  /** The German for what the English look-alike means (*auch* for "also"). */
  englishWordGerman: null | string
  example: null | string
  german: string
  /** The German word: its identity across imports (unique in Wörter). */
  importKey: string
  /** What it means, in English. */
  means: null | string
  /** What it doesn't mean: the English look-alike. */
  notMeans: null | string
  /** Import key of the list word it is, where it is one: the most frequent with exactly that lemma. */
  word: null | string
}

interface FalseFriendRow {
  de: string
  en_means_de: null | string
  example: null | string
  means_en: null | string
  not_en: null | string
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

/**
 * prepare: Wörter's `false_friends` → false friends, in Wörter's order. Each
 * links to the most frequent list word whose lemma is exactly its German
 * (`wordsByLemma`, words in rank order). A German word given twice stops
 * prepare. Every false friend, also in a subset: they are few.
 */
export function readFalseFriends(
  database: DatabaseSync,
  wordsByLemma: readonly { importKey: string; lemma: string }[],
): PreparedFalseFriend[] {
  const rows = database
    .prepare('SELECT de, means_en, not_en, en_means_de, example FROM false_friends ORDER BY rowid')
    .all() as unknown as FalseFriendRow[]
  const firstWord = new Map<string, string>()
  for (const word of wordsByLemma) {
    if (!firstWord.has(word.lemma)) firstWord.set(word.lemma, word.importKey)
  }

  const seen = new Set<string>()
  return rows.map((row) => {
    const german = row.de.trim()
    if (seen.has(german)) throw new Error(`False friend "${german}" is in Wörter twice`)
    seen.add(german)
    return {
      englishWordGerman: text(row.en_means_de),
      example: text(row.example),
      german,
      importKey: german,
      means: text(row.means_en),
      notMeans: text(row.not_en),
      word: firstWord.get(german) ?? null,
    }
  })
}

type Data = Record<string, unknown>

function relationshipID(value: unknown): null | number {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return ((value as { id?: unknown }).id as number | undefined) ?? null
  return value as number
}

function importedFalseFriendFields(friend: PreparedFalseFriend, references: ImportReferences) {
  return {
    englishWordGerman: friend.englishWordGerman,
    example: friend.example,
    german: friend.german,
    means: friend.means,
    notMeans: friend.notMeans,
    // A word the bundle doesn't hold (the seed fixture's) is left out until an import brings it.
    word: friend.word === null ? null : (references.words?.get(friend.word) ?? null),
  }
}

/** False friends take part in re-imports by their German. The word is written as its stored id. */
export const importedFalseFriends: ImportedCollection<PreparedFalseFriend> = {
  collection: 'false-friends',
  // Published as reviewed (ADR 0005).
  createData: (friend, references) => ({
    ...importedFalseFriendFields(friend, references),
    _status: 'published',
    importKey: friend.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => ({
    englishWordGerman: source.englishWordGerman ?? null,
    example: source.example ?? null,
    german: source.german ?? null,
    means: source.means ?? null,
    notMeans: source.notMeans ?? null,
    word: relationshipID(source.word),
  }),
  title: (doc) => String(doc.german ?? ''),
  updateData: importedFalseFriendFields,
}
