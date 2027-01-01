import { DatabaseSync } from 'node:sqlite'

import type { FormLookup } from '@/features/token-links'
import { wordTypes, type WordType } from '@/features/words/constants'
import type { GrammaticalCase } from '@/features/words/forms'
import type { PreparedWord } from './bundle'
import { exampleKindOfSource } from './examples'
import { kebab } from './prepare'
import { preparedTokenLinks } from './token-links'
import { worterShortCases } from './verb-forms'
import {
  collocationPatterns,
  compoundPositions,
  familyRelations,
  fixedPrepositionConfidences,
  wordPartKinds,
  wordPartRoles,
  type CollocationFixedList,
  type CollocationPattern,
  type PreparedCollocation,
  type PreparedCompound,
  type PreparedFamilyMember,
  type PreparedFixedPreposition,
  type PreparedWordPart,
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

/**
 * The columns prepare reads from Wörter's `word_family`, only for the members
 * Wörter shows (`shown = 1`). Left out: provenance (`support`, `sources`),
 * the clustering bookkeeping and the members' frequencies.
 */
interface FamilyRow {
  distance: number
  member_lemma: string
  member_pos: string
  member_word_id: null | number
  relation: string
  via: null | string
  word_id: number
}

/**
 * A word without a common compound (#237) keeps its most frequent rare ones:
 * this many, and only those seen this often per million words in Wörter's
 * spoken or its news German. 0.1 is two occurrences; the many seen once or
 * never are mostly curiosities.
 */
const MAX_RARE_COMPOUNDS = 5
const MIN_RARE_COMPOUND_PER_MILLION = 0.1

/** The columns prepare reads from Wörter's `word_compounds`. */
interface CompoundRow {
  common: number
  compound_lemma: string
  compound_pos: string
  compound_word_id: null | number
  linking: null | string
  position: null | string
  word_id: number
}

/** The columns prepare reads from Wörter's `compound_parts`. Left out: `aligned` and `sources`. */
interface WordPartRow {
  form: null | string
  kind: string
  lemma: null | string
  part_word_id: null | number
  pos: null | string
  role: string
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
    // Linked once every word is known (`linkRelationExamples`).
    words: [],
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
            words: [],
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

function headwordOf(words: WordsByWorterID, worterID: number): number | string {
  return words.get(worterID)?.headword ?? worterID
}

function toFamilyMember(row: FamilyRow, words: WordsByWorterID): PreparedFamilyMember {
  const what = `the family member ${row.member_lemma} of ${headwordOf(words, row.word_id)}`
  return {
    distance: row.distance,
    lemma: row.member_lemma.trim(),
    memberWord: linkedWord(words, row.member_word_id),
    relation: known(familyRelations, row.relation, `family relation "${row.relation}" of ${what}`),
    via: cleanText(row.via),
    wordType: toWordType(row.member_pos, what),
  }
}

function toCompound(row: CompoundRow, words: WordsByWorterID): PreparedCompound {
  const what = `the compound ${row.compound_lemma} of ${headwordOf(words, row.word_id)}`
  const position = cleanText(row.position)
  return {
    compoundWord: linkedWord(words, row.compound_word_id),
    lemma: row.compound_lemma.trim(),
    linking: cleanText(row.linking),
    position: position === null ? null : known(compoundPositions, position, `compound position "${position}" of ${what}`),
    wordType: toWordType(row.compound_pos, what),
  }
}

function toWordPart(row: WordPartRow, words: WordsByWorterID): PreparedWordPart {
  const what = `the part ${row.form ?? row.lemma ?? ''} of ${headwordOf(words, row.word_id)}`
  const pos = cleanText(row.pos)
  return {
    form: cleanText(row.form),
    kind: known(wordPartKinds, row.kind, `word part kind "${row.kind}" of ${what}`),
    lemma: cleanText(row.lemma),
    partWord: linkedWord(words, row.part_word_id),
    role: known(wordPartRoles, row.role, `word part role "${row.role}" of ${what}`),
    wordType: pos === null ? null : toWordType(pos, what),
  }
}

/**
 * The compounds a word shows, in Wörter's order (the most frequent first):
 * the common ones, or its few most frequent when it has only rare ones.
 */
function readCompounds(database: DatabaseSync): CompoundRow[] {
  const rows = database
    .prepare(
      `SELECT word_id, compound_lemma, compound_pos, compound_word_id, position, linking, common
       FROM word_compounds
       WHERE common = 1 OR max(coalesce(sub_pm, 0), coalesce(news_pm, 0)) >= ?
       ORDER BY word_id, sort`,
    )
    .all(MIN_RARE_COMPOUND_PER_MILLION) as unknown as CompoundRow[]
  const withCommon = new Set(rows.filter((row) => row.common === 1).map((row) => row.word_id))
  const rareShown = new Map<number, number>()
  return rows.filter((row) => {
    if (withCommon.has(row.word_id)) return row.common === 1
    const shown = rareShown.get(row.word_id) ?? 0
    rareShown.set(row.word_id, shown + 1)
    return shown < MAX_RARE_COMPOUNDS
  })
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

    const family = byWord(
      database
        .prepare(
          `SELECT word_id, member_lemma, member_pos, member_word_id, relation, distance, via
           FROM word_family WHERE shown = 1 ORDER BY word_id, sort`,
        )
        .all() as unknown as FamilyRow[],
      (row) => toFamilyMember(row, words),
    )
    const compounds = byWord(readCompounds(database), (row) => toCompound(row, words))
    const parts = byWord(
      database
        .prepare(
          `SELECT word_id, kind, role, form, lemma, pos, part_word_id
           FROM compound_parts ORDER BY word_id, sort`,
        )
        .all() as unknown as WordPartRow[],
      (row) => toWordPart(row, words),
    )

    const topics = byWord(
      database
        .prepare('SELECT word_id, topic_id FROM word_topics ORDER BY word_id, sort')
        .all() as unknown as { topic_id: string; word_id: number }[],
      (row) => row.topic_id,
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
    add('wordFamily', family)
    add('compounds', compounds)
    add('wordParts', parts)
    add('topics', topics)
    return relations
  } finally {
    database.close()
  }
}

/**
 * Links each collocation and fixed preposition example of these words as #24
 * links a sentence (the same form lookup over every Wörter word), keeping the
 * list words in it by import key, in order and each once, the word itself
 * left out.
 */
export function linkRelationExamples(words: readonly PreparedWord[], lookup: FormLookup<string>): void {
  const link = (example: PreparedRelationExample, own: string) => {
    const keys = preparedTokenLinks(example.germanSentence, lookup)
      .map((token) => token.word)
      .filter((key): key is string => key !== null && key !== own)
    example.words = [...new Set(keys)]
  }
  for (const word of words) {
    for (const collocation of word.collocations ?? []) link(collocation.example, word.importKey)
    for (const preposition of word.fixedPrepositions ?? []) {
      if (preposition.example) link(preposition.example, word.importKey)
    }
  }
}
