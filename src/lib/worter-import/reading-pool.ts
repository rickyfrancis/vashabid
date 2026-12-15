import { DatabaseSync } from 'node:sqlite'

import { exampleKindOfSource, type ExampleKind } from './examples'
import type { ImportedCollection, ImportReferences } from './imported-collection'
import {
  readRecordingCredit,
  recordingCreditData,
  recordingCreditValues,
  type PreparedRecordingCredit,
  type RecordingColumns,
} from './recording-credit'
import { storedTokenLinks, tokenLinksValues, type PreparedTokenLink } from './token-links'

/**
 * A reading sentence as the Wörter import writes it (#34): a sentence of
 * Wörter's reading pool, to read and listen to after learning its batch. The
 * recording's credit is absent in bundles prepared before #54: load treats it
 * as none.
 */
export interface PreparedReadingSentence extends Partial<PreparedRecordingCredit> {
  /**
   * i+1 score: the highest batch of all the sentence's words (Wörter's
   * `max_batch`). A reading sentence has no own word, so this is the
   * grammar examples' figure (#31), not the "other words" one.
   */
  allWordsMaxBatch: number
  /** The batch the sentence is read after. */
  batch: number
  englishTranslation: null | string
  germanSentence: string
  /** Wörter's id of the sentence: its identity across imports. */
  importKey: string
  /** From Wörter's source (Tatoeba → learner sentence, OpenSubtitles → film and TV line), as examples map it. */
  kind: ExampleKind
  /** How many of the sentence's words are new in its batch (Wörter's `new_words`, a measured figure). */
  newWords: number
  /** Position among the batch's reading sentences, in Wörter's order. */
  order: number
  recordingUrl: null | string
  /** Each word of the sentence linked to its list word (#24), added by prepare. */
  tokens?: PreparedTokenLink[]
  /** i+1 score: how many of the sentence's words are not list words (a measured figure). */
  unknownWords: number
}

/**
 * The columns prepare reads from Wörter's `reading_pool`, the recording's
 * credit among them (#54). Left out (spec #15, as for examples): `source_id`
 * and `source_url`; `source` only names the kind.
 */
interface ReadingRow extends RecordingColumns {
  batch: number
  de: string
  en: null | string
  id: number
  max_batch: number
  new_words: number
  sort: number
  source: string
  unknown: number
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/**
 * prepare: Wörter's `reading_pool` → reading sentences, in batch and Wörter's
 * order; only the given batches' when `batches` is given. Opens the
 * database read-only. Token links are added by prepare, which holds every
 * word's forms.
 */
export function readReadingPool(databasePath: string, batches?: readonly number[]): PreparedReadingSentence[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare(
        `SELECT id, batch, sort, de, en, source, new_words, max_batch, unknown,
                audio_url, audio_license, audio_by, audio_attribution_url
         FROM reading_pool ORDER BY batch, sort, id`,
      )
      .all() as unknown as ReadingRow[]
    return rows
      .filter((row) => !batches || batches.includes(row.batch))
      .map((row) => {
        const germanSentence = cleanText(row.de)
        if (!germanSentence) throw new Error(`The reading sentence ${row.id} has no German sentence`)
        return {
          allWordsMaxBatch: row.max_batch,
          batch: row.batch,
          englishTranslation: cleanText(row.en),
          germanSentence,
          importKey: readingSentenceImportKey(row.id),
          kind: exampleKindOfSource(row.source, `the reading sentence ${row.id}`),
          newWords: row.new_words,
          order: row.sort,
          ...readRecordingCredit(row),
          recordingUrl: cleanText(row.audio_url),
          unknownWords: row.unknown,
        }
      })
  } finally {
    database.close()
  }
}

export function readingSentenceImportKey(worterID: number): string {
  return String(worterID)
}

type Data = Record<string, unknown>

/** A reading sentence's imported fields, as the import writes them (create and update). */
function importedReadingFields(sentence: PreparedReadingSentence, references: ImportReferences) {
  return {
    batch: sentence.batch,
    english: { translation: sentence.englishTranslation },
    germanSentence: sentence.germanSentence,
    kind: sentence.kind,
    order: sentence.order,
    ...recordingCreditData(sentence),
    recordingUrl: sentence.recordingUrl,
    scores: {
      allWordsMaxBatch: sentence.allWordsMaxBatch,
      newWords: sentence.newWords,
      unknownWords: sentence.unknownWords,
    },
    tokenLinks: storedTokenLinks(sentence.tokens, references),
  }
}

/**
 * Reading sentences take part in re-imports by Wörter's id. Their token
 * links point at the words loaded before, by stored id, as examples' do.
 */
export const importedReadingPool: ImportedCollection<PreparedReadingSentence> = {
  collection: 'reading-pool',
  // Published as reviewed (ADR 0005).
  createData: (sentence, references) => ({
    ...importedReadingFields(sentence, references),
    _status: 'published',
    importKey: sentence.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => {
    const english = (source.english as Data | null | undefined) ?? {}
    const scores = (source.scores as Data | null | undefined) ?? {}
    return {
      allWordsMaxBatch: scores.allWordsMaxBatch ?? null,
      batch: source.batch ?? null,
      englishTranslation: english.translation ?? null,
      germanSentence: source.germanSentence ?? null,
      kind: source.kind ?? null,
      newWords: scores.newWords ?? null,
      order: source.order ?? null,
      ...recordingCreditValues(source),
      recordingUrl: source.recordingUrl ?? null,
      unknownWords: scores.unknownWords ?? null,
      ...tokenLinksValues(source),
    }
  },
  title: (doc) => String(doc.germanSentence ?? ''),
  updateData: importedReadingFields,
}
