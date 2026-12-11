import { DatabaseSync } from 'node:sqlite'

/**
 * A word's pronunciation and its own DWDS link (#28): the IPA, the
 * hyphenation, the link to its pronunciation recording (Wikimedia Commons;
 * Vashabid stores no audio) and the word's DWDS page (right for homographs).
 * Where the IPA came from and the recording's license and attribution are
 * left out (#54 decides credits).
 */
export interface PreparedPronunciation {
  dwdsUrl: null | string
  hyphenation: null | string
  ipa: null | string
  recordingUrl: null | string
}

/** The word fields that hold it. */
export interface PreparedWordPronunciation {
  /** Absent in bundles prepared before #28: load treats it as none. */
  pronunciation?: PreparedPronunciation
}

export const noPronunciation: PreparedPronunciation = {
  dwdsUrl: null,
  hyphenation: null,
  ipa: null,
  recordingUrl: null,
}

function cleanText(value: unknown): null | string {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed.length > 0 ? trimmed : null
}

/** A link learners open or play: https only. */
export function httpsLink(value: unknown): null | string {
  const text = cleanText(value)
  if (!text) return null
  try {
    return new URL(text).protocol === 'https:' ? text : null
  } catch {
    return null
  }
}

interface PronunciationRow {
  audio_url: null | string
  dwds_url: null | string
  hyphenation: null | string
  ipa: null | string
  rank: number
}

/** prepare: Wörter's `words.ipa`, `hyphenation`, `audio_url` and `dwds_url`, by rank. Opens the database read-only. */
export function readPronunciations(databasePath: string): Map<number, PreparedPronunciation> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare('SELECT rank, ipa, hyphenation, audio_url, dwds_url FROM words')
      .all() as unknown as PronunciationRow[]
    return new Map(
      rows.map((row) => [
        row.rank,
        {
          dwdsUrl: httpsLink(row.dwds_url),
          hyphenation: cleanText(row.hyphenation),
          ipa: cleanText(row.ipa),
          recordingUrl: httpsLink(row.audio_url),
        },
      ]),
    )
  } finally {
    database.close()
  }
}

/** A word's pronunciation as prepare gives it. */
export function pronunciationOf(
  pronunciations: ReadonlyMap<number, PreparedPronunciation>,
  rank: number,
): PreparedWordPronunciation {
  return { pronunciation: pronunciations.get(rank) ?? noPronunciation }
}

/** What the import writes on a word: its pronunciation fields, null where Wörter has none. */
export function pronunciationData(word: PreparedWordPronunciation) {
  const pronunciation = word.pronunciation ?? noPronunciation
  return {
    dwdsUrl: pronunciation.dwdsUrl,
    hyphenation: pronunciation.hyphenation,
    ipa: pronunciation.ipa,
    recordingUrl: pronunciation.recordingUrl,
  }
}

const pronunciationFields = ['dwdsUrl', 'hyphenation', 'ipa', 'recordingUrl'] as const

/**
 * A word's pronunciation fields as plain values for the fingerprint, each
 * only where it holds something: the fingerprints of words stored before #28
 * keep their hash, Wörter's values reach them as an ordinary update, and an
 * editor's value in an empty field marks the word edited.
 */
export function pronunciationValues(source: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    pronunciationFields.flatMap((field) => {
      const value = cleanText(source[field])
      return value === null ? [] : [[field, value] as const]
    }),
  )
}
