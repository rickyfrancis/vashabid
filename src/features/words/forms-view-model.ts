import type { GenderRule, Word } from '@payload-types'

import { genderRuleAnchor } from '@/features/gender-rules/anchor'
import { genderTendencyOf, tendencyShare } from '@/features/gender-rules/tendencies'
import { cleanText } from '@/lib/content'
import {
  adjectiveDeclensions,
  declensionGenders,
  grammaticalCases,
  type AdjectiveDeclension,
  type DeclensionGender,
  type GrammaticalCase,
  type NounArticle,
} from './forms'

/** The gender rule a noun's ending follows, as the word page links it. */
export interface WordDetailGenderRuleViewModel {
  /** The rule's id on the gender rules page. */
  anchor: string
  article: NounArticle
  ending: string
  reliability: null | number
}

/** The weaker hint a noun's ending gives, when it follows no gender rule (#280). */
export interface WordDetailGenderTendencyViewModel {
  /** The ending's id on the gender rules page. */
  anchor: string
  article: NounArticle
  ending: string
  /** The noun has another gender than most with its ending. */
  exception: boolean
  /** The share of nouns with the ending that have its article. */
  share: number
}

export interface WordDetailNounCaseViewModel {
  grammaticalCase: GrammaticalCase
  plural: null | string
  singular: null | string
}

export interface WordDetailNounViewModel {
  allArticles: NounArticle[]
  article: NounArticle | null
  /** The four cases in grammar order, each in both numbers; empty without forms. */
  cases: WordDetailNounCaseViewModel[]
  gender: NounArticle | null
  genderException: boolean
  genderRule: null | WordDetailGenderRuleViewModel
  genderTendency: null | WordDetailGenderTendencyViewModel
  genitive: null | string
  pluralForm: null | string
  pluralIssue: null | string
  pluralOnly: boolean
  pluralPattern: null | string
  singularOnly: boolean
}

export interface WordDetailDeclensionViewModel {
  declension: AdjectiveDeclension
  rows: {
    forms: Record<DeclensionGender, null | string>
    grammaticalCase: GrammaticalCase
  }[]
}

export interface WordDetailAdjectiveViewModel {
  comparative: null | string
  /** Strong, weak, mixed: only those the word has. */
  declensions: WordDetailDeclensionViewModel[]
  superlative: null | string
}

export interface WordDetailPrepositionViewModel {
  caseNote: null | string
  contractionOf: null | string
  governedCases: GrammaticalCase[]
}

/** The forms sections of the word page, each null when the word has no such data. */
export interface WordDetailFormsViewModel {
  adjective: null | WordDetailAdjectiveViewModel
  noun: null | WordDetailNounViewModel
  preposition: null | WordDetailPrepositionViewModel
}

function relationID(value: unknown): null | number {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'number') {
    return (value as { id: number }).id
  }
  return null
}

/** The id of the gender rule a noun links to, for the page to load it. */
export function nounGenderRuleID(word: Word): null | number {
  return word.wordType === 'noun' ? relationID(word.noun?.genderRule) : null
}

function toGenderRule(rule: GenderRule | undefined): null | WordDetailGenderRuleViewModel {
  const ending = cleanText(rule?.ending)
  if (!rule || !ending) return null
  return {
    anchor: genderRuleAnchor(ending),
    article: rule.article,
    ending,
    reliability: typeof rule.reliability === 'number' ? rule.reliability : null,
  }
}

/** Nothing for a noun with a gender rule, without a singular article, or with two genders. */
function toGenderTendency(word: Word): null | WordDetailGenderTendencyViewModel {
  const article = word.noun?.article ?? word.gender
  if (!article || word.noun?.pluralOnly || (word.noun?.allArticles?.length ?? 0) > 1) return null
  if (nounGenderRuleID(word) !== null) return null
  const tendency = genderTendencyOf(word.headword.trim().replace(/^(der|die|das) /, ''))
  return tendency && {
    anchor: genderRuleAnchor(tendency.ending),
    article: tendency.article,
    ending: tendency.ending,
    exception: tendency.article !== article,
    share: tendencyShare(tendency),
  }
}

function toNounDetail(word: Word, genderRules: GenderRule[]): WordDetailNounViewModel {
  const noun = word.noun ?? {}
  const cases = grammaticalCases
    .map((grammaticalCase) => {
      const formOf = (number: 'plural' | 'singular') =>
        cleanText(
          noun.cases?.find((row) => row.grammaticalCase === grammaticalCase && row.number === number)
            ?.form,
        )
      return { grammaticalCase, plural: formOf('plural'), singular: formOf('singular') }
    })
    .filter((row) => row.singular !== null || row.plural !== null)
  const ruleID = nounGenderRuleID(word)

  return {
    allArticles: [...(noun.allArticles ?? [])],
    article: noun.article ?? word.gender ?? null,
    cases,
    gender: word.gender ?? null,
    genderException: noun.genderException === true,
    genderRule: toGenderRule(genderRules.find((rule) => rule.id === ruleID)),
    genderTendency: toGenderTendency(word),
    genitive: cleanText(noun.genitive),
    pluralForm: cleanText(word.pluralForm),
    pluralIssue: cleanText(noun.pluralIssue),
    pluralOnly: noun.pluralOnly === true,
    pluralPattern: cleanText(noun.pluralPattern),
    singularOnly: noun.singularOnly === true,
  }
}

function toAdjectiveDetail(word: Word): null | WordDetailAdjectiveViewModel {
  const adjective = word.adjective
  const comparative = cleanText(adjective?.comparative)
  const superlative = cleanText(adjective?.superlative)
  const rows = adjective?.declension ?? []
  const declensions = adjectiveDeclensions
    .map((declension) => ({
      declension,
      rows: grammaticalCases
        .map((grammaticalCase) => {
          const forms = Object.fromEntries(
            declensionGenders.map((gender) => [
              gender,
              cleanText(
                rows.find(
                  (row) =>
                    row.declension === declension &&
                    row.grammaticalCase === grammaticalCase &&
                    row.gender === gender,
                )?.form,
              ),
            ]),
          ) as Record<DeclensionGender, null | string>
          return { forms, grammaticalCase }
        })
        .filter((row) => Object.values(row.forms).some((form) => form !== null)),
    }))
    .filter((table) => table.rows.length > 0)

  if (comparative === null && superlative === null && declensions.length === 0) return null
  return { comparative, declensions, superlative }
}

function toPrepositionDetail(word: Word): null | WordDetailPrepositionViewModel {
  const preposition = word.preposition
  const caseNote = cleanText(preposition?.caseNote)
  const contractionOf = cleanText(preposition?.contractionOf)
  const governedCases = grammaticalCases.filter((grammaticalCase) =>
    (preposition?.governedCases ?? []).includes(grammaticalCase),
  )
  if (caseNote === null && contractionOf === null && governedCases.length === 0) return null
  return { caseNote, contractionOf, governedCases }
}

/**
 * The word page's forms sections (#20): a noun's articles, cases and gender
 * rule, an adjective's comparison and declension, a preposition's case and a
 * contraction's parts. A section is null when the word has none of its data.
 */
export function toWordForms(word: Word, genderRules: GenderRule[] = []): WordDetailFormsViewModel {
  return {
    adjective: toAdjectiveDetail(word),
    noun: word.wordType === 'noun' ? toNounDetail(word, genderRules) : null,
    preposition: toPrepositionDetail(word),
  }
}
