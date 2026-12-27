import type { Phrase } from '@payload-types'

import { cleanRows, cleanText } from '@/lib/content'
import { reviewedBangla } from '@/lib/content/reviewed-bangla'
import type { WordUsageLabel } from '@/features/words/constants'
import {
  PhraseRepository,
  PhraseWordRepository,
  type PhraseRepositoryPort,
  type PhraseWordRepositoryPort,
} from './repository'
import { toPhraseListQuery } from './query'
import type {
  PhraseCardViewModel,
  PhraseDetailViewModel,
  PhraseListFilters,
  PhraseListResult,
  PhraseListSearchParams,
  WordPhrasesViewModel,
} from './types'

/** Phrases per page of the phrase list. */
export const PHRASE_LIST_PAGE_SIZE = 50

/** Phrases a word page lists; the rest are on the phrase list filtered by the word. */
export const WORD_PAGE_PHRASES = 10

/**
 * A word row's word id; null when the word was deleted (the row keeps a
 * null word: `ON DELETE SET NULL`), whatever the generated type says.
 */
function relationshipID(value: null | number | { id: number } | undefined): null | number {
  if (value === null || value === undefined) return null
  return typeof value === 'number' ? value : value.id
}

function banglaMeaningOf(phrase: null | Pick<Phrase, 'bangla' | 'review'>): { banglaMeaning?: string } {
  const banglaMeaning = phrase ? reviewedBangla(phrase, phrase.bangla?.meaning) : null
  return banglaMeaning ? { banglaMeaning } : {}
}

function toCard(phrase: Phrase, bangla = true): null | PhraseCardViewModel {
  const text = cleanText(phrase.phrase)
  const slug = cleanText(phrase.slug)
  if (!text || !slug) return null
  return {
    ...(bangla ? banglaMeaningOf(phrase) : {}),
    english: cleanRows(phrase.english?.terms, 'term')[0] ?? null,
    phrase: text,
    slug,
    type: phrase.type,
    usageLabels: [...((phrase.usageLabels ?? []) as WordUsageLabel[])],
  }
}

function toCards(phrases: Phrase[], bangla = true): PhraseCardViewModel[] {
  return phrases.map((phrase) => toCard(phrase, bangla)).filter((card) => card !== null)
}

function readSingle(value: string | string[] | undefined): { canonical: boolean; value?: string } {
  if (value === undefined) return { canonical: true }
  if (Array.isArray(value) || value.trim() !== value || value === '') return { canonical: false }
  return { canonical: true, value }
}

/** The filters a query asks for, and whether it asked for them canonically. */
function normalize(searchParams: PhraseListSearchParams): { canonical: boolean; filters: PhraseListFilters } {
  let canonical = Object.keys(searchParams).every((key) => key === 'page' || key === 'word')
  const filters: PhraseListFilters = { page: 1 }

  const word = readSingle(searchParams.word)
  canonical &&= word.canonical
  if (word.value) filters.word = word.value

  const page = readSingle(searchParams.page)
  canonical &&= page.canonical
  if (page.value !== undefined) {
    const parsed = Number(page.value)
    if (/^\d+$/.test(page.value) && Number.isSafeInteger(parsed) && parsed > 1 && String(parsed) === page.value) {
      filters.page = parsed
    } else {
      canonical = false
    }
  }

  return { canonical, filters }
}

export class PhraseService {
  constructor(
    private readonly phrases: PhraseRepositoryPort = new PhraseRepository(),
    private readonly words: PhraseWordRepositoryPort = new PhraseWordRepository(),
  ) {}

  /** The phrase list (#26): Wörter's phrases most frequent first, all or those with one word. */
  async getListPage(searchParams: PhraseListSearchParams): Promise<PhraseListResult> {
    const { canonical, filters } = normalize(searchParams)
    const word = filters.word ? await this.words.findPublishedBySlug(filters.word) : null
    if (filters.word && !word) {
      return { kind: 'redirect', query: toPhraseListQuery({ page: 1 }) }
    }
    if (!canonical) return { kind: 'redirect', query: toPhraseListQuery(filters) }

    const result = await this.phrases.findPublishedPage({
      limit: PHRASE_LIST_PAGE_SIZE,
      page: filters.page,
      ...(word ? { wordID: word.id } : {}),
    })
    const lastPage = Math.max(1, result.totalPages)
    if (filters.page > lastPage) {
      return { kind: 'redirect', query: toPhraseListQuery({ ...filters, page: lastPage }) }
    }

    return {
      kind: 'page',
      page: {
        filters,
        pagination: {
          hasNextPage: result.hasNextPage,
          hasPrevPage: result.hasPrevPage,
          page: filters.page,
          totalDocs: result.totalDocs,
          totalPages: result.totalPages,
        },
        phrases: toCards(result.docs),
        word: word ? { headword: word.headword.trim(), slug: word.slug } : null,
      },
    }
  }

  /** A phrase page (#26): the phrase with its English, example and words linked to their pages. */
  async getDetailPage(slug: string): Promise<null | PhraseDetailViewModel> {
    const phrase = await this.phrases.findPublishedBySlug(slug)
    const card = phrase ? toCard(phrase) : null
    if (!phrase || !card) return null

    const rows = (phrase.words ?? []).flatMap((row) => {
      const id = relationshipID(row.word)
      return id === null ? [] : [{ headword: row.headword === true, id }]
    })
    const linked = new Map(
      (await this.words.findByIDs([...new Set(rows.map((row) => row.id))]))
        .filter((word) => word.linkable)
        .map((word) => [word.id, word]),
    )
    const germanExample = cleanText(phrase.example?.germanSentence)
    const explanation = reviewedBangla(phrase, phrase.bangla?.explanation)
    const exampleTranslation = reviewedBangla(phrase, phrase.bangla?.exampleTranslation)

    return {
      ...banglaMeaningOf(phrase),
      ...(explanation ? { banglaExplanation: explanation } : {}),
      english: cleanRows(phrase.english?.terms, 'term'),
      example: germanExample
        ? {
            ...(exampleTranslation ? { banglaTranslation: exampleTranslation } : {}),
            english: cleanText(phrase.example?.englishTranslation),
            german: germanExample,
          }
        : null,
      germanNote: cleanText(phrase.germanNote),
      phrase: card.phrase,
      slug: card.slug,
      type: phrase.type,
      // The current type first: an editor may change it without touching the others.
      types: [phrase.type, ...(phrase.types ?? []).filter((type) => type !== phrase.type)],
      usageLabels: card.usageLabels,
      variants: cleanRows(phrase.variants, 'variant'),
      words: rows.flatMap((row) => {
        const word = linked.get(row.id)
        return word ? [{ headword: word.headword.trim(), isHeadword: row.headword, slug: word.slug }] : []
      }),
    }
  }

  /**
   * A word page's phrases (#26): its main phrase, linked when a phrase with
   * that text exists, and its most frequent phrases. Null for a word that
   * isn't published.
   */
  async getWordPhrases(
    wordSlug: string,
    /** Whether the reader wants Bangla (#43). */
    { bangla = true }: { bangla?: boolean } = {},
  ): Promise<null | WordPhrasesViewModel> {
    const word = await this.words.findPublishedBySlug(wordSlug)
    if (!word) return null

    const mainPhrase = cleanText(word.mainPhrase?.phrase)
    const [result, filed] = await Promise.all([
      this.phrases.findPublishedPage({ ...(bangla ? {} : { bangla }), limit: WORD_PAGE_PHRASES, page: 1, wordID: word.id }),
      mainPhrase ? this.phrases.findPublishedByPhrase(mainPhrase) : Promise.resolve(null),
    ])

    return {
      mainPhrase: mainPhrase
        ? {
            ...(bangla ? banglaMeaningOf(filed) : {}),
            english: cleanText(word.mainPhrase?.english),
            phrase: mainPhrase,
            slug: filed?.slug ?? null,
          }
        : null,
      phrases: toCards(result.docs, bangla),
      total: result.totalDocs,
      wordSlug: word.slug,
    }
  }
}
