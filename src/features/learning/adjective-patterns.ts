import type { AdjectiveDeclension, DeclensionGender, GrammaticalCase } from '@/features/words/forms'
import { formAlternatives } from './form-cards'
import {
  articles,
  formsAfter,
  mostlyWithoutArticle,
  nominativeArticles,
  patternGenders,
  prepositions,
  type PatternNoun,
} from './patterns'
import type { WordId } from './types'

/** An adjective with the declension Wörter lists for it, and the nouns it goes with. */
export interface PatternAdjective {
  /** Each cell as imported, by `declension case gender` (weak dative feminine: der guten). */
  forms: Partial<Record<string, string>>
  /** The basic form, as the question shows it. */
  lemma: string
  /** The nouns, among those asked for, that Wörter lists it with as a collocation. */
  nounIds: readonly WordId[]
  wordId: WordId
}

/** The adjectives pattern cards (#95) ask with. */
export interface PatternAdjectivesPort {
  /**
   * The published, active adjectives with a declension that Wörter lists as a
   * collocation with a noun, both among these words; and, among them or not,
   * those that suit most nouns.
   */
  findAdjectives(wordIds: readonly WordId[]): Promise<PatternAdjective[]>
}

/** The adjectives a noun without a collocation is asked with: they go with most nouns. */
export const adjectivesForMostNouns = ['gut', 'neu', 'alt', 'groß', 'klein', 'schön'] as const

export const suitsMostNouns = ({ lemma }: Pick<PatternAdjective, 'lemma'>): boolean =>
  (adjectivesForMostNouns as readonly string[]).includes(lemma)

/** What an adjective pattern card shows: mit einer ___ Frau (gut), Dativ, after ein. Never the answer. */
export interface AdjectiveQuestion {
  /** The adjective's basic form. */
  adjective: string
  /** The article before the gap; null in the strong declension, which has none. */
  article: null | string
  declension: AdjectiveDeclension
  grammaticalCase: GrammaticalCase
  /** What the phrase follows: a preposition, or das ist / das sind for the nominative. */
  introduction: string
  /** The noun in the case asked, without an article of its own: that would show a strong ending (der → guter). */
  noun: string
  plural: boolean
}

interface AdjectivePattern {
  declension: AdjectiveDeclension
  gender: DeclensionGender
  grammaticalCase: GrammaticalCase
}

const declensions = ['weak', 'mixed', 'strong'] as const satisfies readonly AdjectiveDeclension[]
const cases = ['nominative', 'accusative', 'dative', 'genitive'] as const satisfies readonly GrammaticalCase[]

/**
 * Every adjective pattern by its key, in the order they are introduced, after
 * the article patterns: weak, mixed, strong; within each, nominative,
 * accusative, dative, genitive. A card stores the key, so it never changes.
 */
const patterns: ReadonlyMap<string, AdjectivePattern> = new Map(
  declensions.flatMap((declension) =>
    cases.flatMap((grammaticalCase) =>
      patternGenders.map((gender) => [`adjective:${declension}:${grammaticalCase}:${gender}`, { declension, gender, grammaticalCase }] as const),
    ),
  ),
)

export const adjectivePatternKeys: readonly string[] = [...patterns.keys()]

export const isAdjectivePattern = (key: string): boolean => patterns.has(key)

/** The article before the adjective: der, ein (kein in the plural), or none. */
function articleOf({ declension, gender, grammaticalCase }: AdjectivePattern): null | string {
  if (declension === 'strong') return null
  if (grammaticalCase !== 'nominative') return articles[declension === 'weak' ? 'definite' : 'indefinite'][grammaticalCase][gender]
  if (declension === 'weak') return nominativeArticles[gender]
  return { feminine: 'eine', masculine: 'ein', neuter: 'ein', plural: 'keine' }[gender]
}

/**
 * Adjectives Wörter gives endings that standard German doesn't: they stay as
 * they are before a noun (ein rosa Kleid), or never stand before one (entzwei, leid).
 */
const undeclined: ReadonlySet<string> = new Set(['entzwei', 'leid', 'lila', 'okay', 'orange', 'pink', 'rosa', 'sexy', 'super'])

/** Adjectives that speak of several things: verschiedene Länder, but not ein verschiedenes Land. */
const pluralOnly: ReadonlySet<string> = new Set(['divers', 'sämtlich', 'unterschiedlich', 'unzählig', 'verschieden', 'zahllos', 'zahlreich'])

/**
 * The adjective's own forms in a cell, its article taken off: dem guten →
 * guten. None when any form the cell lists isn't one word after it, so nothing
 * but the adjective is ever asked for.
 */
function adjectiveForms(cell: null | string | undefined, article: null | string): string[] {
  const forms = formAlternatives(cell).map((form) => (article && form.startsWith(`${article} `) ? form.slice(article.length + 1) : form))
  const oneWord = (form: string) => form !== article && /^\p{L}+(-\p{L}+)*$/u.test(form)
  return forms.every(oneWord) ? [...new Set(forms)] : []
}

/**
 * Whether a noun is declined like an adjective (ein Beamter, der Beamte): it
 * would show the ending asked. Wörter lists its forms without an article too;
 * for a few neuter ones only those after das, which end in -e and -en (das
 * Freie, dem Freien).
 */
function declinedLikeAdjective({ forms, gender }: PatternNoun): boolean {
  const bare = [forms.singular, forms.plural].some((cells) =>
    formAlternatives(cells.nominative).some((form) => !/^(der|die|das) /.test(form)),
  )
  if (bare) return true
  const [nominative] = formsAfter(forms.singular.nominative, 'das')
  return gender === 'das' && nominative?.endsWith('e') === true && formsAfter(forms.singular.dative, 'dem').includes(`${nominative}n`)
}

/**
 * A masculine or neuter noun has in the dative the form of its accusative
 * (dem Samen, dem Verb), also where Wörter lists another before it (dem Same,
 * dem Verbe); one with its own -n keeps it (dem Herzen).
 */
function usualDative([first, ...others]: readonly string[], [accusative]: readonly string[]): null | string {
  if (first === undefined) return null
  return !first.endsWith('n') && others.includes(accusative) ? accusative : first
}

/**
 * The noun as it stands after the adjective; null when it doesn't fit the
 * pattern. Without an article the genitive needs a noun that shows it: wegen
 * guten Wetters, but not wegen guten Jungen.
 */
function nounForm({ declension, gender, grammaticalCase }: AdjectivePattern, noun: PatternNoun): null | string {
  const plural = gender === 'plural'
  if (!plural && noun.gender !== nominativeArticles[gender]) return null
  const forms = noun.forms[plural ? 'plural' : 'singular']
  const cell = forms[grammaticalCase]
  if (mostlyWithoutArticle(forms.nominative) || mostlyWithoutArticle(cell) || declinedLikeAdjective(noun)) return null
  const article = grammaticalCase === 'nominative' ? nominativeArticles[gender] : articles.definite[grammaticalCase][gender]
  const found = formsAfter(cell, article)
  if (!plural && grammaticalCase === 'dative' && gender !== 'feminine') return usualDative(found, formsAfter(forms.accusative, articles.definite.accusative[gender]))
  if (declension !== 'strong' || grammaticalCase !== 'genitive' || article !== 'des') return found[0] ?? null
  const nominatives = formsAfter(forms.nominative, nominativeArticles[gender])
  return found.find((form) => form.endsWith('s') && !nominatives.includes(form)) ?? null
}

/**
 * What an adjective pattern asks with this noun and adjective, and every
 * answer that is right, the usual one first; null when they don't fit it or
 * the key is no adjective pattern.
 */
export function askAdjectivePattern(
  key: string,
  noun: PatternNoun,
  adjective: PatternAdjective,
): { accepted: string[]; question: AdjectiveQuestion } | null {
  const pattern = patterns.get(key)
  if (!pattern) return null
  const form = nounForm(pattern, noun)
  const { declension, gender, grammaticalCase } = pattern
  const plural = gender === 'plural'
  if (form === null || undeclined.has(adjective.lemma) || (!plural && pluralOnly.has(adjective.lemma))) return null

  const article = articleOf(pattern)
  const accepted = adjectiveForms(adjective.forms[`${declension} ${grammaticalCase} ${gender}`], article)
  // A basic form that is an answer would show it: das ist die ___ Frau (müde).
  if (accepted.length === 0 || accepted.includes(adjective.lemma)) return null

  return {
    accepted,
    question: {
      adjective: adjective.lemma,
      article,
      declension,
      grammaticalCase,
      introduction: grammaticalCase === 'nominative' ? (plural ? 'das sind' : 'das ist') : prepositions[grammaticalCase],
      noun: form,
      plural,
    },
  }
}
