import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's batch and frequency tables, copied from the Wörter snapshot's
 * schema (`.schema batches`, `.schema cefr_batches`, `.schema word_frequency`).
 * `createWorterDatabase` creates them empty; `addBatchFigures` fills them.
 */
export const BATCH_TABLES = `CREATE TABLE batches (
  batch INTEGER PRIMARY KEY, words INTEGER NOT NULL,
  coverage_spoken REAL NOT NULL, gain_spoken REAL NOT NULL,
  coverage_written REAL NOT NULL, gain_written REAL NOT NULL
);
CREATE TABLE cefr_batches (
  cefr TEXT PRIMARY KEY, batch INTEGER NOT NULL, rated_words INTEGER NOT NULL, learnt_words INTEGER NOT NULL,
  share REAL NOT NULL
);
CREATE TABLE word_frequency (
  word_id INTEGER PRIMARY KEY REFERENCES words(id),
  freq_spoken REAL NOT NULL, freq_written REAL NOT NULL, written_count REAL NOT NULL,
  written_spoken_ratio REAL NOT NULL, register_flag TEXT, written_rank INTEGER, forms_written TEXT
);`

export interface WorterBatchRow {
  batch: number
  coverage_spoken: number
  coverage_written: number
  gain_spoken: number
  gain_written: number
  words: number
}

export interface WorterCefrBatchRow {
  batch: number
  cefr: string
  learnt_words: number
  rated_words: number
  share: number
}

/** A word's measured figures: its `words` columns and its `word_frequency` row. */
export interface WorterWordFigures {
  coverage_spoken: number
  coverage_written: number
  freq_spoken: number
  freq_written: number
  frequency: number
  per_million: number
  /** The word's `words.rank`; its `word_frequency` row joins on the word id. */
  rank: number
  register_flag?: null | string
  written_count: number
  written_rank?: null | number
}

export function addBatchFigures(
  databasePath: string,
  {
    batches = [],
    cefrBatches = [],
    words = [],
  }: {
    batches?: readonly WorterBatchRow[]
    cefrBatches?: readonly WorterCefrBatchRow[]
    words?: readonly WorterWordFigures[]
  },
): void {
  const database = new DatabaseSync(databasePath)
  try {
    const insertBatch = database.prepare(
      `INSERT INTO batches (batch, words, coverage_spoken, gain_spoken, coverage_written, gain_written)
       VALUES (:batch, :words, :coverage_spoken, :gain_spoken, :coverage_written, :gain_written)`,
    )
    for (const batch of batches) insertBatch.run({ ...batch })

    const insertCefr = database.prepare(
      `INSERT INTO cefr_batches (cefr, batch, rated_words, learnt_words, share)
       VALUES (:cefr, :batch, :rated_words, :learnt_words, :share)`,
    )
    for (const row of cefrBatches) insertCefr.run({ ...row })

    const updateWord = database.prepare(
      `UPDATE words SET frequency = :frequency, per_million = :per_million,
         coverage_spoken = :coverage_spoken, coverage_written = :coverage_written
       WHERE rank = :rank`,
    )
    const insertFrequency = database.prepare(
      `INSERT INTO word_frequency (word_id, freq_spoken, freq_written, written_count, written_spoken_ratio, register_flag, written_rank)
       SELECT id, :freq_spoken, :freq_written, :written_count, :freq_written / :freq_spoken, :register_flag, :written_rank
       FROM words WHERE rank = :rank`,
    )
    for (const word of words) {
      updateWord.run({
        coverage_spoken: word.coverage_spoken,
        coverage_written: word.coverage_written,
        frequency: word.frequency,
        per_million: word.per_million,
        rank: word.rank,
      })
      insertFrequency.run({
        freq_spoken: word.freq_spoken,
        freq_written: word.freq_written,
        rank: word.rank,
        register_flag: word.register_flag ?? null,
        written_count: word.written_count,
        written_rank: word.written_rank ?? null,
      })
    }
  } finally {
    database.close()
  }
}
