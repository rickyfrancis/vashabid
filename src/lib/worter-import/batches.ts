import { DatabaseSync } from 'node:sqlite'

import type { ImportedCollection } from './imported-collection'

/**
 * A batch as the Wörter import writes it: Wörter's measured coverage figures
 * after the batch (spoken: film and TV German; written: the news), in percent,
 * and what the batch adds to them.
 */
export interface PreparedBatch {
  batch: number
  coverageSpoken: number
  coverageWritten: number
  gainSpoken: number
  gainWritten: number
  /** The batch number: a batch's identity across Wörter imports. */
  importKey: string
  /** How many words the batch holds (the last batch holds fewer than 100). */
  words: number
}

interface BatchRow {
  batch: number
  coverage_spoken: number
  coverage_written: number
  gain_spoken: number
  gain_written: number
  words: number
}

export function batchImportKey(batch: number): string {
  return String(batch)
}

/** prepare: Wörter's `batches` table → batch documents, in batch order. */
export function prepareBatches(
  databasePath: string,
  { batches }: { batches?: readonly number[] } = {},
): PreparedBatch[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare(
        `SELECT batch, words, coverage_spoken, gain_spoken, coverage_written, gain_written
         FROM batches ORDER BY batch`,
      )
      .all() as unknown as BatchRow[]
    return rows
      .filter((row) => !batches || batches.includes(row.batch))
      .map((row) => ({
        batch: row.batch,
        coverageSpoken: row.coverage_spoken,
        coverageWritten: row.coverage_written,
        gainSpoken: row.gain_spoken,
        gainWritten: row.gain_written,
        importKey: batchImportKey(row.batch),
        words: row.words,
      }))
  } finally {
    database.close()
  }
}

/** A batch's imported fields: all of them measured figures. */
function importedBatchFields(batch: PreparedBatch) {
  return {
    batch: batch.batch,
    coverageSpoken: batch.coverageSpoken,
    coverageWritten: batch.coverageWritten,
    gainSpoken: batch.gainSpoken,
    gainWritten: batch.gainWritten,
    words: batch.words,
  }
}

/** Batches take part in re-imports by their batch number. */
export const importedBatches: ImportedCollection<PreparedBatch> = {
  collection: 'batches',
  createData: (batch) => ({
    ...importedBatchFields(batch),
    importKey: batch.importKey,
    lifecycleStatus: 'active',
  }),
  // Stored fingerprints from before #61 cover the batch's fields as of #27.
  fieldsBeforeRecording: [
    ['batch', 'coverageSpoken', 'coverageWritten', 'gainSpoken', 'gainWritten', 'words'],
  ],
  importedValues: (source) => ({
    batch: source.batch ?? null,
    coverageSpoken: source.coverageSpoken ?? null,
    coverageWritten: source.coverageWritten ?? null,
    gainSpoken: source.gainSpoken ?? null,
    gainWritten: source.gainWritten ?? null,
    words: source.words ?? null,
  }),
  title: (doc) => (doc.batch === undefined || doc.batch === null ? '' : `Batch ${doc.batch}`),
  updateData: importedBatchFields,
}
