import { DatabaseSync } from 'node:sqlite'

/**
 * A word's measured figures as the Wörter import writes them (read-only in
 * the admin). Coverage is in percent: the share of film and TV German
 * (spoken) and of the news (written) that the words up to and including this
 * one cover. The coverage shares are this word's own share of all spoken and
 * of all written tokens, in percent, so a set of words covers the sum of its
 * shares. Null where Wörter has no figure.
 */
export interface PreparedWordMeasures {
  coverageShareSpoken: null | number
  coverageShareWritten: null | number
  coverageSpoken: null | number
  coverageWritten: null | number
  /** Occurrences in the spoken corpus (OpenSubtitles). */
  frequency: null | number
  /** Occurrences per million spoken tokens. */
  perMillion: null | number
  /** Where the word is more frequent: spoken, written or neutral. */
  registerFlag: null | WordRegisterFlag
  spokenPerMillion: null | number
  writtenPerMillion: null | number
  /** The word's rank in the news. */
  writtenRank: null | number
}

export const wordRegisterFlags = ['spoken', 'written', 'neutral'] as const
export type WordRegisterFlag = (typeof wordRegisterFlags)[number]

interface MeasuresRow {
  coverage_spoken: null | number
  coverage_written: null | number
  freq_spoken: null | number
  freq_written: null | number
  frequency: null | number
  per_million: null | number
  rank: number
  register_flag: null | string
  written_count: null | number
  written_rank: null | number
}

/**
 * Wörter's corpus totals. Spoken figures are per million spoken tokens, so
 * the spoken total is one million. Wörter stores no written total: it is the
 * one its written coverage was computed against, read off the last word with
 * a written coverage (the sum of the news counts up to it over its coverage),
 * where rounding weighs least.
 */
export interface CorpusTotals {
  spokenPerMillion: number
  writtenTokens: null | number
}

export const SPOKEN_PER_MILLION_TOTAL = 1_000_000

export function corpusTotals(rows: readonly MeasuresRow[]): CorpusTotals {
  let writtenSoFar = 0
  let writtenTokens: null | number = null
  for (const row of rows) {
    writtenSoFar += row.written_count ?? 0
    if (row.written_count !== null && row.coverage_written) {
      writtenTokens = (writtenSoFar * 100) / row.coverage_written
    }
  }
  return { spokenPerMillion: SPOKEN_PER_MILLION_TOTAL, writtenTokens }
}

function toRegisterFlag(value: null | string, rank: number): null | WordRegisterFlag {
  if (value === null || value.trim() === '') return null
  if (!(wordRegisterFlags as readonly string[]).includes(value)) {
    throw new Error(`Unknown Wörter register flag "${value}" for rank ${rank}`)
  }
  return value as WordRegisterFlag
}

function readMeasuresRows(databasePath: string): MeasuresRow[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    return database
      .prepare(
        `SELECT w.rank, w.frequency, w.per_million, w.coverage_spoken, w.coverage_written,
                f.freq_spoken, f.freq_written, f.written_count, f.register_flag, f.written_rank
         FROM words w LEFT JOIN word_frequency f ON f.word_id = w.id
         ORDER BY w.rank`,
      )
      .all() as unknown as MeasuresRow[]
  } finally {
    database.close()
  }
}

/** prepare: every word's measured figures and coverage shares, by rank. */
export function prepareWordMeasures(databasePath: string): Map<number, PreparedWordMeasures> {
  const rows = readMeasuresRows(databasePath)
  const totals = corpusTotals(rows)
  return new Map(
    rows.map((row) => [
      row.rank,
      {
        coverageShareSpoken:
          row.per_million === null ? null : (row.per_million * 100) / totals.spokenPerMillion,
        coverageShareWritten:
          row.written_count === null || !totals.writtenTokens
            ? null
            : (row.written_count * 100) / totals.writtenTokens,
        coverageSpoken: row.coverage_spoken,
        coverageWritten: row.coverage_written,
        frequency: row.frequency,
        perMillion: row.per_million,
        registerFlag: toRegisterFlag(row.register_flag, row.rank),
        spokenPerMillion: row.freq_spoken,
        writtenPerMillion: row.freq_written,
        writtenRank: row.written_rank,
      },
    ]),
  )
}

/** A word without figures (not in Wörter's frequency tables). */
export const noWordMeasures: PreparedWordMeasures = {
  coverageShareSpoken: null,
  coverageShareWritten: null,
  coverageSpoken: null,
  coverageWritten: null,
  frequency: null,
  perMillion: null,
  registerFlag: null,
  spokenPerMillion: null,
  writtenPerMillion: null,
  writtenRank: null,
}

/** The measured figures of a stored word or of the import's data, as plain values. */
export function wordMeasuresValues(source: unknown): PreparedWordMeasures {
  const measures = (source ?? {}) as Partial<Record<keyof PreparedWordMeasures, unknown>>
  const values = { ...noWordMeasures }
  for (const key of Object.keys(noWordMeasures) as (keyof PreparedWordMeasures)[]) {
    const value = measures[key]
    ;(values as Record<string, unknown>)[key] = value === undefined ? null : value
  }
  return values
}
