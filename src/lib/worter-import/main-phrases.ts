import { DatabaseSync } from 'node:sqlite'

/**
 * A word's main phrase (#26): the phrase a word is mostly learnt in (*es tut
 * mir leid* for *leid*), with its English. Wörter gives one to a handful of
 * words.
 */
export interface PreparedMainPhrase {
  english: null | string
  phrase: string
}

/** The word fields that hold it. */
export interface PreparedWordMainPhrase {
  /** Absent in bundles prepared before #26: load treats it as none. */
  mainPhrase?: null | PreparedMainPhrase
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/** prepare: Wörter's `words.main_phrase` / `main_phrase_en`, by rank. Opens the database read-only. */
export function readMainPhrases(databasePath: string): Map<number, PreparedMainPhrase> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare('SELECT rank, main_phrase, main_phrase_en FROM words WHERE main_phrase IS NOT NULL')
      .all() as unknown as { main_phrase: null | string; main_phrase_en: null | string; rank: number }[]
    return new Map(
      rows.flatMap((row) => {
        const phrase = cleanText(row.main_phrase)
        return phrase ? [[row.rank, { english: cleanText(row.main_phrase_en), phrase }] as const] : []
      }),
    )
  } finally {
    database.close()
  }
}

/** A word's main phrase as prepare gives it: none for most words. */
export function mainPhraseOf(mainPhrases: ReadonlyMap<number, PreparedMainPhrase>, rank: number): PreparedWordMainPhrase {
  return { mainPhrase: mainPhrases.get(rank) ?? null }
}

/** What the import writes on a word: its main phrase, or an empty group. */
export function mainPhraseData(word: PreparedWordMainPhrase) {
  return {
    mainPhrase: { english: word.mainPhrase?.english ?? null, phrase: word.mainPhrase?.phrase ?? null },
  }
}

/**
 * A word's main phrase as plain values for the fingerprint. A word with
 * neither a phrase nor English projects to nothing, so the fingerprints of
 * words stored before #26 keep their hash; either one alone (an editor's
 * English) counts, so an editor's value marks the word edited.
 */
export function mainPhraseValues(source: Record<string, unknown>): {
  mainPhrase?: { english: unknown; phrase: unknown }
} {
  const group = source.mainPhrase as null | Record<string, unknown> | undefined
  if (!group?.phrase && !group?.english) return {}
  return { mainPhrase: { english: group.english ?? null, phrase: group.phrase ?? null } }
}
