import type { Word } from '@payload-types'

import { cleanText } from '@/lib/content'
import { grammaticalCases, type GrammaticalCase } from './forms'
import {
  verbPersons,
  verbTenses,
  type VerbAuxiliary,
  type VerbPerson,
  type VerbReflexive,
  type VerbReflexiveUse,
  type VerbTense,
  type VerbTransitivity,
  type VerbType,
} from './verb-forms'

export interface WordDetailConjugationTableViewModel {
  /** The persons the tense or mood has, in grammar order. */
  rows: { form: string; person: VerbPerson }[]
  tense: VerbTense
}

export interface WordDetailVerbReflexiveViewModel {
  /** sich freuen, as learners say it. */
  infinitive: string
  /** The reflexive pronoun's case; null where Wörter only says how often. */
  pronoun: null | VerbReflexive
  /** Measured: the share of reflexive uses, 0 to 1. */
  share: null | number
  use: null | VerbReflexiveUse
}

/** The word page's verb section (#21). */
export interface WordDetailVerbViewModel {
  ablaut: null | string
  auxiliaries: VerbAuxiliary[]
  auxiliaryNote: null | string
  /** One table per tense or mood the verb has, in grammar order. */
  conjugation: WordDetailConjugationTableViewModel[]
  irregular: boolean
  meaningPatterns: { englishMeaning: null | string; pattern: string }[]
  /** Measured object cases, in grammar order. */
  objectCases: GrammaticalCase[]
  /**
   * The imported Perfekt, third person singular (ist gegangen, ist gewachsen /
   * hat gewachst): the auxiliary's example, as Wörter conjugates it.
   */
  perfectExample: null | string
  prepositions: { grammaticalCase: GrammaticalCase | null; preposition: string }[]
  presentChange: null | string
  principalParts: {
    infinitive: string
    partizip2: null | string
    praeteritum: null | string
    present3sg: null | string
  }
  reflexive: null | WordDetailVerbReflexiveViewModel
  separablePrefix: null | string
  strongClass: null | number
  /** Null where Wörter has none or does not know it. */
  transitivity: Exclude<VerbTransitivity, 'unknown'> | null
  verbType: null | VerbType
}

function toConjugation(verb: NonNullable<Word['verb']>): WordDetailConjugationTableViewModel[] {
  const cells = verb.conjugation ?? []
  return verbTenses
    .map((tense) => ({
      rows: verbPersons
        .map((person) => {
          const form = cleanText(
            cells.find((cell) => cell.tense === tense && cell.person === person)?.form,
          )
          return form === null ? null : { form, person }
        })
        .filter((row) => row !== null),
      tense,
    }))
    .filter((table) => table.rows.length > 0)
}

function toReflexive(lemma: string, verb: NonNullable<Word['verb']>) {
  const pronoun = verb.reflexive ?? null
  const use = verb.reflexiveUse ?? null
  if (pronoun === null && use === null) return null
  return {
    infinitive: `${pronoun === 'dative' ? 'sich (Dat)' : 'sich'} ${lemma}`,
    pronoun,
    share: typeof verb.reflexiveShare === 'number' ? verb.reflexiveShare : null,
    use,
  }
}

/**
 * The word page's verb section (#21): principal parts, auxiliary with its
 * note, the conjugation per tense and mood, valency, prepositions and
 * reflexive use. Null for a word that is not a verb, or a verb without any
 * verb data.
 */
export function toVerbDetail(word: Word): null | WordDetailVerbViewModel {
  const verb = word.verb
  if (word.wordType !== 'verb' || !verb) return null
  const lemma = word.lemma.trim()

  const detail: WordDetailVerbViewModel = {
    ablaut: cleanText(verb.ablaut),
    auxiliaries: [...(verb.auxiliaries ?? [])],
    auxiliaryNote: cleanText(verb.auxiliaryNote),
    conjugation: toConjugation(verb),
    irregular: verb.irregular === true,
    meaningPatterns: (verb.meaningPatterns ?? [])
      .map((row) => ({ englishMeaning: cleanText(row.englishMeaning), pattern: cleanText(row.pattern) }))
      .filter((row): row is { englishMeaning: null | string; pattern: string } => row.pattern !== null),
    objectCases: grammaticalCases.filter((grammaticalCase) =>
      (verb.objectCases ?? []).includes(grammaticalCase),
    ),
    perfectExample: cleanText(
      verb.conjugation?.find((cell) => cell.tense === 'perfect' && cell.person === 'third-singular')
        ?.form,
    ),
    prepositions: (verb.prepositions ?? [])
      .map((row) => ({ grammaticalCase: row.grammaticalCase ?? null, preposition: cleanText(row.preposition) }))
      .filter(
        (row): row is { grammaticalCase: GrammaticalCase | null; preposition: string } =>
          row.preposition !== null,
      ),
    presentChange: cleanText(verb.presentChange),
    principalParts: {
      infinitive: lemma,
      partizip2: cleanText(verb.partizip2),
      praeteritum: cleanText(verb.praeteritum),
      present3sg: cleanText(verb.present3sg),
    },
    reflexive: toReflexive(lemma, verb),
    separablePrefix: verb.separable === false ? null : cleanText(verb.separablePrefix),
    strongClass: typeof verb.strongClass === 'number' ? verb.strongClass : null,
    transitivity: verb.transitivity && verb.transitivity !== 'unknown' ? verb.transitivity : null,
    verbType: verb.verbType ?? null,
  }

  const { infinitive, ...principalParts } = detail.principalParts
  const hasData =
    Object.values(principalParts).some((part) => part !== null) ||
    detail.auxiliaries.length > 0 ||
    detail.conjugation.length > 0 ||
    detail.meaningPatterns.length > 0 ||
    detail.objectCases.length > 0 ||
    detail.prepositions.length > 0 ||
    detail.reflexive !== null ||
    detail.transitivity !== null ||
    detail.verbType !== null
  return infinitive && hasData ? detail : null
}
