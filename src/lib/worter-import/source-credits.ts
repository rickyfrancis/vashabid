import { cleanText, httpsLink } from '@/lib/content'
import { isWorterOwnText, type SourceTextReader } from './source-texts'

/**
 * The credits of Wörter's text sources next to what they credit (#97, ADR
 * 0007): a grammar explanation names the page it comes from, a grammar
 * exercise its author; both with their link and license. Wörter's own texts
 * have none.
 */

/** An explanation's credit. */
export interface PreparedExplanationCredit {
  sourceLicense: null | string
  /** The title of the page it comes from. */
  sourceTitle: null | string
  sourceUrl: null | string
}

/** An exercise's credit; all null without one. */
export interface PreparedExerciseCredit {
  sourceAuthor: null | string
  sourceLicense: null | string
  sourceUrl: null | string
}

const noExerciseCredit: PreparedExerciseCredit = { sourceAuthor: null, sourceLicense: null, sourceUrl: null }

/** prepare: an explanation's credit; null for one of Wörter's own, or where nothing is known. */
export function readExplanationCredit(
  row: { license: null | string; title: null | string; url: null | string },
  readText: SourceTextReader,
): null | PreparedExplanationCredit {
  if (isWorterOwnText(row)) return null
  const credit = { sourceLicense: readText(row.license), sourceTitle: cleanText(row.title), sourceUrl: httpsLink(row.url) }
  return Object.values(credit).some(Boolean) ? credit : null
}

/**
 * prepare: an exercise's credit. A gap-fill Wörter generated from a Tatoeba
 * sentence links to that sentence's page where Wörter has its number.
 */
export function readExerciseCredit(
  row: { author: null | string; license: null | string; source: string; source_id: null | number; url: null | string },
  readText: SourceTextReader,
): PreparedExerciseCredit {
  if (isWorterOwnText(row)) return noExerciseCredit
  const sentencePage =
    row.source === 'generated' && row.source_id !== null ? `https://tatoeba.org/sentences/show/${row.source_id}` : null
  return {
    sourceAuthor: readText(row.author),
    sourceLicense: readText(row.license),
    sourceUrl: sentencePage ?? httpsLink(row.url),
  }
}

type Data = Record<string, unknown>

/** What the import writes beside an explanation: the credit, null where there is none. */
export function explanationCreditData(credit: null | PreparedExplanationCredit | undefined): PreparedExplanationCredit {
  return {
    sourceLicense: credit?.sourceLicense ?? null,
    sourceTitle: credit?.sourceTitle ?? null,
    sourceUrl: credit?.sourceUrl ?? null,
  }
}

/** What the import writes on an exercise. */
export function exerciseCreditData(exercise: Partial<PreparedExerciseCredit>): PreparedExerciseCredit {
  return {
    sourceAuthor: exercise.sourceAuthor ?? null,
    sourceLicense: exercise.sourceLicense ?? null,
    sourceUrl: exercise.sourceUrl ?? null,
  }
}

/** The fields of a credit that hold something. */
function heldFields(source: Data, fields: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = source[field]
      return typeof value === 'string' && value !== '' ? [[field, value] as const] : []
    }),
  )
}

/**
 * The credits of a topic's explanations as plain values for the fingerprint,
 * one per explanation, and only where one holds something: a topic with only
 * Wörter's own explanations keeps the fingerprint it had before #97.
 */
export function explanationCreditValues(rows: readonly Data[]): { explanationCredits?: Data[] } {
  const credits = rows.map((row) => heldFields(row, ['sourceLicense', 'sourceTitle', 'sourceUrl']))
  return credits.some((credit) => Object.keys(credit).length > 0) ? { explanationCredits: credits } : {}
}

/** An exercise's credit for the fingerprint, each field only where it holds something (as #54's). */
export function exerciseCreditValues(source: Data): Record<string, string> {
  return heldFields(source, Object.keys(noExerciseCredit))
}
