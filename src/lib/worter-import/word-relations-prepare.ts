import { DatabaseSync } from 'node:sqlite'

import { wordTypes, type WordType } from '@/features/words/constants'
import type { GrammaticalCase } from '@/features/words/forms'
import type { PreparedWord } from './bundle'
import { exampleKindOfSource } from './examples'
import { kebab } from './prepare'
import { worterShortCases } from './verb-forms'
import {
  collocationPatterns,
  fixedPrepositionConfidences,
  type CollocationFixedList,
  type CollocationPattern,
  type PreparedCollocation,
  type PreparedFixedPreposition,
  type PreparedRelationExample,
  type PreparedWordRelations,
} from './word-relations'

/**
 * The columns prepare reads from Wörter's `collocations`. Left out (spec
 * #15): `source` (which corpus found it), `example_id` (a source sentence
 * id) and `case_measured`.
 */
interface CollocationRow {
  case: null | string
  case_share: null | number
  count: number
  example_de: string
  example_en: null | string
  example_source: string
  example_url: null | string
  fixed: null | string
  fixed_case: null | string
  leipzig_score: null | number
  partner: string
  partner_pos: string
  partner_word_id: null | number
  pattern: string
  phrase: null | string
  prep: null | string
  score: number
  weak: number
  word_id: number
}

/**
 * The columns prepare reads from Wörter's `fixed_prepositions`. Left out
 * (spec #15): `sources` and `example_id` (provenance, a source sentence id).
 */
interface FixedPrepositionRow {
  case: null | string
  case_share: null | number
  confidence: string
  count: number
  display: string
  english: null | string
  example_de: null | string
  example_en: null | string
  example_source: null | string
  lift: null | number
  note: null | string
  object_count: number
  preposition: string
  share: null | number
  word_id: number
}

/** The Wörter words by Wörter's word id: to name a word and to link a list word by its import key. */
type WordsByWorterID = ReadonlyMap<number, Pick<PreparedWord, 'headword' | 'importKey'>>

function cleanText(value: null | string | undefined): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function known<T extends string>(values: readonly T[], value: string, what: string): T {
  if (!(values as readonly string[]).includes(value)) throw new Error(`Unknown Wörter ${what}`)
  return value as T
}

/** A Wörter part of speech as a word type; an unknown one stops prepare. */
function toWordType(pos: string, what: string): WordType {
  return known(wordTypes, kebab(pos), `part of speech "${pos}" of ${what}`)
}

/** Akk / Dat / Gen as a grammatical case; an unknown one stops prepare. */
function toCase(value: null | string, what: string): GrammaticalCase | null {
  const name = cleanText(value)
  if (name === null) return null
  const grammaticalCase = worterShortCases[name]
  if (!grammaticalCase) throw new Error(`Unknown Wörter case "${name}" of ${what}`)
  return grammaticalCase
}

const fixedLists: Record<string, CollocationFixedList> = {
  fixed_prepositions: 'fixed-prepositions',
  'words.prepositions': 'verb-prepositions',
}

/**
 * The example kind of a relation's example: Wörter's relation tables name
 * news sentences `leipzig`, its examples `leipzig-news`; the rest maps as
 * #23 maps example sources.
 */
function toExampleKind(exampleSource: string, what: string) {
  return exampleKindOfSource(exampleSource === 'leipzig' ? 'leipzig-news' : exampleSource, what)
}

function linkedWord(words: WordsByWorterID, worterID: null | number): null | string {
  return worterID === null ? null : (words.get(worterID)?.importKey ?? null)
}

function toCollocation(row: CollocationRow, words: WordsByWorterID): PreparedCollocation {
  const what = `the collocation ${row.partner} of ${words.get(row.word_id)?.headword ?? row.word_id}`
  const kind = toExampleKind(row.example_source, what)
  const example: PreparedRelationExample = {
    englishTranslation: cleanText(row.example_en),
    germanSentence: row.example_de.trim(),
    kind,
    link: kind === 'news-sentence' ? cleanText(row.example_url) : null,
  }
  const fixed = cleanText(row.fixed)
  if (fixed !== null && !fixedLists[fixed]) throw new Error(`Unknown Wörter fixed list "${fixed}" of ${what}`)
  return {
    example,
    fixed: fixed === null ? null : fixedLists[fixed],
    fixedCase: toCase(row.fixed_case, what),
    grammaticalCase: toCase(row.case, what),
    measures: {
      caseShare: row.case_share,
      count: row.count,
      leipzigScore: row.leipzig_score,
      score: row.score,
    },
    partner: row.partner.trim(),
    partnerWord: linkedWord(words, row.partner_word_id),
    partnerWordType: toWordType(row.partner_pos, what),
    pattern: known<CollocationPattern>(collocationPatterns, kebab(row.pattern), `collocation pattern "${row.pattern}" of ${what}`),
    phrase: cleanText(row.phrase),
    preposition: cleanText(row.prep),
    weak: row.weak === 1,
  }
}

function toFixedPreposition(row: FixedPrepositionRow, words: WordsByWorterID): PreparedFixedPreposition {
  const what = `the fixed preposition ${row.display}`
  const germanSentence = cleanText(row.example_de)
  return {
    confidence: known(fixedPrepositionConfidences, row.confidence, `confidence "${row.confidence}" of ${what}`),
    display: row.display.trim(),
    english: cleanText(row.english),
    example:
      germanSentence === null
        ? null
        : {
            englishTranslation: cleanText(row.example_en),
            germanSentence,
            kind: toExampleKind(row.example_source ?? '', `${what} of ${words.get(row.word_id)?.headword ?? row.word_id}`),
            link: null,
          },
    grammaticalCase: toCase(row.case, what),
    measures: {
      caseShare: row.case_share,
      count: row.count,
      lift: row.lift,
      objectCount: row.object_count,
      share: row.share,
    },
    note: cleanText(row.note),
    preposition: row.preposition.trim(),
  }
}

/** Rows grouped by Wörter's word id, in the order read. */
function byWord<TRow extends { word_id: number }, TValue>(
  rows: readonly TRow[],
  map: (row: TRow) => TValue,
): Map<number, TValue[]> {
  const grouped = new Map<number, TValue[]>()
  for (const row of rows) {
    const list = grouped.get(row.word_id) ?? []
    list.push(map(row))
    grouped.set(row.word_id, list)
  }
  return grouped
}

/**
 * prepare: Wörter's relation tables → each word's relations, by Wörter's
 * word id, in Wörter's order. `words` holds every Wörter word, so a link to a
 * list word outside a subset is kept. Opens the database read-only.
 */
export function readWordRelations(
  databasePath: string,
  words: WordsByWorterID,
): Map<number, PreparedWordRelations> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const collocations = byWord(
      database
        .prepare(
          `SELECT word_id, partner, partner_pos, partner_word_id, pattern, prep, phrase, "case", case_share,
                  score, count, leipzig_score, example_source, example_de, example_en, example_url,
                  fixed, fixed_case, weak
           FROM collocations ORDER BY word_id, sort`,
        )
        .all() as unknown as CollocationRow[],
      (row) => toCollocation(row, words),
    )

    const fixedPrepositions = byWord(
      database
        .prepare(
          `SELECT word_id, preposition, "case", case_share, display, confidence, count, object_count, share, lift,
                  english, example_source, example_de, example_en, note
           FROM fixed_prepositions ORDER BY word_id, sort`,
        )
        .all() as unknown as FixedPrepositionRow[],
      (row) => toFixedPreposition(row, words),
    )

    const relations = new Map<number, PreparedWordRelations>()
    const add = <TKey extends keyof PreparedWordRelations>(
      key: TKey,
      lists: Map<number, NonNullable<PreparedWordRelations[TKey]>>,
    ) => {
      for (const [worterID, list] of lists) {
        relations.set(worterID, { ...relations.get(worterID), [key]: list })
      }
    }
    add('collocations', collocations)
    add('fixedPrepositions', fixedPrepositions)
    return relations
  } finally {
    database.close()
  }
}
