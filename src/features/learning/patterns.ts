import type { DeclensionGender, GrammaticalCase, GrammaticalNumber, NounArticle } from '@/features/words/forms'
import { formAlternatives } from './form-cards'
import type { WordId } from './types'

/** A noun of the learner's vocabulary with what Wörter lists for it: its case forms with their article. */
export interface PatternNoun {
  /** Each cell as imported (dem Mann / dem Manne); absent or null for a form the noun lacks. */
  forms: Record<GrammaticalNumber, Partial<Record<GrammaticalCase, null | string>>>
  /** The main article; null for a plural-only noun. */
  gender: NounArticle | null
  wordId: WordId
}

/** The nouns pattern cards (#94) ask with. */
export interface PatternNounsPort {
  /** Those of these words that are published, active nouns with case forms; the others are left out. */
  findNouns(wordIds: readonly WordId[]): Promise<PatternNoun[]>
}

export type ArticleKind = 'definite' | 'indefinite'

/** What a pattern card shows: mit ___ (die Frau), Dativ, definite. Never the answer. */
export interface PatternQuestion {
  articleKind: ArticleKind
  grammaticalCase: GrammaticalCase
  /** The noun with its nominative article. */
  noun: string
  plural: boolean
  preposition: string
}

const cases = ['accusative', 'dative', 'genitive'] as const
const articleKinds = ['definite', 'indefinite'] as const
export const patternGenders = ['masculine', 'feminine', 'neuter', 'plural'] as const satisfies readonly DeclensionGender[]

type PatternCase = (typeof cases)[number]

interface ArticlePattern {
  articleKind: ArticleKind
  gender: DeclensionGender
  grammaticalCase: PatternCase
}

/** A preposition that takes only this case. */
export const prepositions: Record<PatternCase, string> = { accusative: 'für', dative: 'mit', genitive: 'wegen' }

export const nominativeArticles: Record<DeclensionGender, NounArticle> = { feminine: 'die', masculine: 'der', neuter: 'das', plural: 'die' }

export const articles: Record<ArticleKind, Record<PatternCase, Record<DeclensionGender, string>>> = {
  definite: {
    accusative: { feminine: 'die', masculine: 'den', neuter: 'das', plural: 'die' },
    dative: { feminine: 'der', masculine: 'dem', neuter: 'dem', plural: 'den' },
    genitive: { feminine: 'der', masculine: 'des', neuter: 'des', plural: 'der' },
  },
  // ein has no plural: kein stands in for it.
  indefinite: {
    accusative: { feminine: 'eine', masculine: 'einen', neuter: 'ein', plural: 'keine' },
    dative: { feminine: 'einer', masculine: 'einem', neuter: 'einem', plural: 'keinen' },
    genitive: { feminine: 'einer', masculine: 'eines', neuter: 'eines', plural: 'keiner' },
  },
}

/**
 * Every pattern by its key, in the order they are introduced: accusative,
 * dative, genitive; within each, definite before indefinite. The key is what
 * a card stores, so it never changes; its first part is the kind of pattern.
 * The adjective endings (`adjective-patterns.ts`) come after these.
 */
const patterns: ReadonlyMap<string, ArticlePattern> = new Map(
  cases.flatMap((grammaticalCase) =>
    articleKinds.flatMap((articleKind) =>
      patternGenders.map((gender) => [
        `article:${grammaticalCase}:${articleKind}:${gender}`,
        { articleKind, gender, grammaticalCase },
      ] as const),
    ),
  ),
)

export const patternKeys: readonly string[] = [...patterns.keys()]

/** A cell's forms with this article, the article taken off: dem Mann / dem Manne → Mann, Manne. */
export const formsAfter = (cell: null | string | undefined, article: string): string[] =>
  formAlternatives(cell).flatMap((form) => (form.startsWith(`${article} `) ? [form.slice(article.length + 1)] : []))

/** Wörter puts the article in brackets where the noun mostly goes without one: (das) Deutsch. */
export const mostlyWithoutArticle = (cell: null | string | undefined) => cell?.includes('(') === true

/**
 * What a pattern asks with this noun, and every answer that is right, the
 * usual one first; null when the noun doesn't fit it (another gender, no such
 * form) or the key is no pattern.
 *
 * Only a cell's forms in the pattern's gender count: a noun of two genders
 * (der / die Trüffel) is asked in the one its question shows. After ein and
 * kein the noun has the form it has after der, and those Wörter lists itself
 * for a noun declined like an adjective (ein Beamter).
 */
export function askPattern(key: string, noun: PatternNoun): { accepted: string[]; question: PatternQuestion } | null {
  const pattern = patterns.get(key)
  if (!pattern) return null
  const { articleKind, gender, grammaticalCase } = pattern
  const plural = gender === 'plural'
  if (!plural && noun.gender !== nominativeArticles[gender]) return null

  const forms = noun.forms[plural ? 'plural' : 'singular']
  const cell = forms[grammaticalCase]
  if (mostlyWithoutArticle(forms.nominative) || mostlyWithoutArticle(cell)) return null
  const [nominative] = formsAfter(forms.nominative, nominativeArticles[gender])
  const definite = formsAfter(cell, articles.definite[grammaticalCase][gender])
  if (!nominative || definite.length === 0) return null

  const article = articles[articleKind][grammaticalCase][gender]
  const listed = articleKind === 'indefinite' ? formsAfter(cell, article) : []
  // The one ending that differs: für das Beste, but für ein Bestes.
  const ownEnding = listed.length > 0 && grammaticalCase === 'accusative' && gender === 'neuter'
  const accepted = new Set((ownEnding ? listed : [...listed, ...definite]).map((form) => `${article} ${form}`))
  return {
    accepted: [...accepted],
    question: {
      articleKind,
      grammaticalCase,
      noun: `${nominativeArticles[gender]} ${nominative}`,
      plural,
      preposition: prepositions[grammaticalCase],
    },
  }
}
