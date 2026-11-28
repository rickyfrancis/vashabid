import { DatabaseSync } from 'node:sqlite'

import type { GrammaticalCase } from '@/features/words/forms'
import type {
  VerbAuxiliary,
  VerbPerson,
  VerbReflexive,
  VerbReflexiveUse,
  VerbTense,
  VerbTransitivity,
  VerbType,
} from '@/features/words/verb-forms'

/**
 * How a verb changes and how it builds sentences, as the Wörter import
 * writes them. The conjugation is one row per cell, as Wörter writes it
 * (alternatives such as `geh! / gehe!` kept in the cell), so search by any
 * form (#29) can index every form and review cards (#37) can read the
 * principal parts.
 */
export interface PreparedVerbForms {
  /** The vowel series of a strong verb (e – i – a). */
  ablaut: null | string
  /** The perfect's auxiliary; both in Wörter's order (sein/haben: mostly sein). */
  auxiliaries: VerbAuxiliary[]
  /** When which auxiliary is used. */
  auxiliaryNote: null | string
  /** Every tense and mood × person, in Wörter's order. */
  conjugation: PreparedConjugationCell[]
  irregular: boolean
  /** Valency: an English meaning per sentence pattern. */
  meaningPatterns: PreparedMeaningPattern[]
  /** Measured figure (read-only): the object cases Wörter counted. */
  objectCases: GrammaticalCase[]
  partizip2: null | string
  praeteritum: null | string
  prepositions: PreparedVerbPreposition[]
  /** Present third person singular (geht, fängt an). */
  present3sg: null | string
  /** The stem change of du and er (du fährst, er fährt). */
  presentChange: null | string
  /** The case of the reflexive pronoun, for a reflexive verb. */
  reflexive: null | VerbReflexive
  /** Measured figure (read-only): the share of reflexive uses, 0 to 1. */
  reflexiveShare: null | number
  reflexiveUse: null | VerbReflexiveUse
  separable: boolean
  /** The separable prefix (an, wiedergut), read off the split forms. */
  separablePrefix: null | string
  /** The strong-verb class (1–7). */
  strongClass: null | number
  transitivity: null | VerbTransitivity
  verbType: null | VerbType
}

export interface PreparedConjugationCell {
  form: string
  person: VerbPerson
  tense: VerbTense
}

export interface PreparedMeaningPattern {
  english: string
  pattern: string
}

export interface PreparedVerbPreposition {
  /** Null where Wörter names no case (hinter). */
  grammaticalCase: GrammaticalCase | null
  preposition: string
}

interface VerbWordRow {
  ablaut: null | string
  auxiliary: null | string
  auxiliary_note: null | string
  display: string
  id: number
  is_irregular: null | number
  lemma: string
  object_cases: null | string
  partizip2: null | string
  praeteritum: null | string
  prepositions: null | string
  present_3sg: null | string
  present_change: null | string
  rank: number
  reflexive: null | string
  reflexive_share: null | number
  reflexive_use: null | string
  separable: null | number
  strong_class: null | number
  transitivity: null | string
  valency: null | string
  verb_type: null | string
}

interface ConjugationRow {
  form: string
  person: string
  tense: string
  word_id: number
}

const worterTenses: Record<string, VerbTense> = {
  'Futur I': 'future-1',
  'Futur II': 'future-2',
  Imperativ: 'imperative',
  'Konjunktiv I': 'subjunctive-1',
  'Konjunktiv II': 'subjunctive-2',
  'Konjunktiv II (würde)': 'subjunctive-2-wuerde',
  Perfekt: 'perfect',
  Plusquamperfekt: 'pluperfect',
  Präsens: 'present',
  Präteritum: 'preterite',
}

const worterPersons: Record<string, VerbPerson> = {
  'er/sie/es': 'third-singular',
  du: 'second-singular',
  ich: 'first-singular',
  ihr: 'second-plural',
  Sie: 'formal',
  'sie/Sie': 'third-plural',
  wir: 'first-plural',
}

const worterAuxiliaries: Record<string, VerbAuxiliary[]> = {
  haben: ['haben'],
  'haben/sein': ['haben', 'sein'],
  sein: ['sein'],
  'sein/haben': ['sein', 'haben'],
}

const worterVerbTypes: Record<string, VerbType> = {
  'irregular (mixed)': 'mixed',
  'irregular (strong)': 'strong',
  regular: 'regular',
}

const worterReflexives: Record<string, VerbReflexive> = {
  sich: 'accusative',
  'sich (Dat)': 'dative',
}

const worterReflexiveUses: Record<string, VerbReflexiveUse> = {
  also: 'also',
  often: 'often',
  only: 'only',
}

const worterTransitivities: Record<string, VerbTransitivity> = {
  clause: 'clause',
  intransitive: 'intransitive',
  prepositional: 'prepositional',
  reflexive: 'reflexive',
  unknown: 'unknown',
}

/** Wörter's short case names (`Akk`, `Dat`, `Gen`). */
const worterShortCases: Record<string, GrammaticalCase> = {
  Akk: 'accusative',
  Dat: 'dative',
  Gen: 'genitive',
}

function known<T>(values: Record<string, T>, value: string, what: string, display: string): T {
  const mapped = values[value]
  if (mapped === undefined) throw new Error(`Unknown Wörter ${what} "${value}" for ${display}`)
  return mapped
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function knownOrNull<T>(
  values: Record<string, T>,
  value: null | string,
  what: string,
  display: string,
): null | T {
  const trimmed = text(value)
  return trimmed === null ? null : known(values, trimmed, what, display)
}

function jsonArray(value: null | string, what: string, display: string): unknown[] {
  if (text(value) === null) return []
  const parsed: unknown = JSON.parse(value as string)
  if (!Array.isArray(parsed)) throw new Error(`Wörter ${what} of ${display} is not a list`)
  return parsed
}

function toPrepositions(row: VerbWordRow): PreparedVerbPreposition[] {
  return jsonArray(row.prepositions, 'prepositions', row.display).map((entry) => {
    const [preposition, caseName] = String(entry).split('+').map((part) => part.trim())
    return {
      grammaticalCase: caseName ? known(worterShortCases, caseName, 'case', row.display) : null,
      preposition,
    }
  })
}

function toMeaningPatterns(row: VerbWordRow): PreparedMeaningPattern[] {
  return jsonArray(row.valency, 'valency', row.display).map((entry) => {
    const { en, pattern } = (entry ?? {}) as { en?: unknown; pattern?: unknown }
    return { english: String(en ?? '').trim(), pattern: String(pattern ?? '').trim() }
  })
}

/**
 * The separable prefix, read off a split form: the words after the finite
 * verb of the present (or, without one, the Präteritum), joined, where the
 * lemma starts with them (`macht wieder gut` → `wiedergut`).
 */
function toSeparablePrefix(row: VerbWordRow): null | string {
  if (row.separable !== 1) return null
  const split = text(row.present_3sg) ?? text(row.praeteritum)
  if (split === null) return null
  const [first] = split.split(' / ')
  const prefix = first.trim().split(/\s+/).slice(1).join('')
  return prefix.length > 0 && row.lemma.startsWith(prefix) ? prefix : null
}

function toVerbForms(row: VerbWordRow, conjugation: ConjugationRow[]): PreparedVerbForms {
  const { display } = row
  return {
    ablaut: text(row.ablaut),
    auxiliaries: knownOrNull(worterAuxiliaries, row.auxiliary, 'auxiliary', display) ?? [],
    auxiliaryNote: text(row.auxiliary_note),
    conjugation: conjugation.map((cell) => ({
      form: cell.form.trim(),
      person: known(worterPersons, cell.person, 'person', display),
      tense: known(worterTenses, cell.tense, 'tense', display),
    })),
    irregular: row.is_irregular === 1,
    meaningPatterns: toMeaningPatterns(row),
    objectCases: jsonArray(row.object_cases, 'object cases', display).map((name) =>
      known(worterShortCases, String(name), 'object case', display),
    ),
    partizip2: text(row.partizip2),
    praeteritum: text(row.praeteritum),
    prepositions: toPrepositions(row),
    present3sg: text(row.present_3sg),
    presentChange: text(row.present_change),
    reflexive: knownOrNull(worterReflexives, row.reflexive, 'reflexive', display),
    reflexiveShare: row.reflexive_share,
    reflexiveUse: knownOrNull(worterReflexiveUses, row.reflexive_use, 'reflexive use', display),
    separable: row.separable === 1,
    separablePrefix: toSeparablePrefix(row),
    strongClass: row.strong_class,
    transitivity: knownOrNull(worterTransitivities, row.transitivity, 'transitivity', display),
    verbType: knownOrNull(worterVerbTypes, row.verb_type, 'verb type', display),
  }
}

/**
 * Reads the verb forms of every verb from Wörter's `words` columns and its
 * `conjugations` table, by rank. Opens the database read-only.
 */
export function readVerbForms(databasePath: string): Map<number, PreparedVerbForms> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const verbs = database
      .prepare(
        `SELECT id, rank, lemma, display, present_3sg, praeteritum, partizip2, auxiliary,
                auxiliary_note, separable, verb_type, is_irregular, present_change, ablaut,
                strong_class, object_cases, transitivity, valency, prepositions, reflexive,
                reflexive_share, reflexive_use
         FROM words WHERE pos = 'verb'`,
      )
      .all() as unknown as VerbWordRow[]
    const cells = new Map<number, ConjugationRow[]>()
    for (const cell of database
      .prepare(`SELECT word_id, tense, person, form FROM conjugations ORDER BY word_id, sort`)
      .all() as unknown as ConjugationRow[]) {
      const list = cells.get(cell.word_id) ?? []
      list.push(cell)
      cells.set(cell.word_id, list)
    }
    return new Map(verbs.map((verb) => [verb.rank, toVerbForms(verb, cells.get(verb.id) ?? [])]))
  } finally {
    database.close()
  }
}
