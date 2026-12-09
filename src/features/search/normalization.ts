import { cleanUserText, generateGermanAlternatives } from '@/lib/german'
import { cefrLevels, type CefrLevel } from '@/lib/payload/fields'
import { wordTypes, type WordType } from '@/features/words/constants'
import { foldSearchKey, searchKeysFor } from './search-keys'
import type {
  NormalizedSearchParams,
  NormalizedSearchQuery,
  SearchCanonicalQuery,
  SearchParams,
  SeparableCandidate,
} from './types'

const wordTypeAliases: Record<string, WordType> = {
  adjective: 'adjective',
  adjectives: 'adjective',
  adverb: 'adverb',
  adverbs: 'adverb',
  article: 'article-determiner',
  articles: 'article-determiner',
  conjunction: 'conjunction',
  conjunctions: 'conjunction',
  contraction: 'preposition-contraction',
  contractions: 'preposition-contraction',
  determiner: 'article-determiner',
  determiners: 'article-determiner',
  interjection: 'interjection',
  interjections: 'interjection',
  noun: 'noun',
  nouns: 'noun',
  numeral: 'numeral',
  numerals: 'numeral',
  particle: 'particle',
  particles: 'particle',
  preposition: 'preposition',
  prepositions: 'preposition',
  pronoun: 'pronoun',
  pronouns: 'pronoun',
  verb: 'verb',
  verbs: 'verb',
  'বিশেষ্য': 'noun',
  'ক্রিয়া': 'verb',
  'বিশেষণ': 'adjective',
  'ক্রিয়াবিশেষণ': 'adverb',
  'পদান্বয়ী অব্যয়': 'preposition',
  'পদান্বয়ী': 'preposition',
  'অব্যয়': 'preposition',
  'সংযোজক অব্যয়': 'conjunction',
  'সংযোজক': 'conjunction',
  'সর্বনাম': 'pronoun',
  'আবেগসূচক অব্যয়': 'interjection',
  'আবেগসূচক': 'interjection',
  'সংখ্যাবাচক শব্দ': 'numeral',
  'সংখ্যাবাচক': 'numeral',
  'নির্ধারক': 'article-determiner',
  'নিপাত': 'particle',
}

function cefrFromToken(token: string): CefrLevel | undefined {
  const upper = token.toLocaleUpperCase('de-DE')
  return cefrLevels.find((level) => level === upper)
}

function wordTypeFromToken(token: string): WordType | undefined {
  const normalized = token.toLocaleLowerCase('de-DE')
  return wordTypeAliases[normalized] ??
    wordTypes.find((wordType) => wordType === normalized)
}

export function normalizeSearchQuery(value: string): NormalizedSearchQuery {
  const displayQuery = cleanUserText(value)
  const lowered = displayQuery.toLocaleLowerCase('de-DE')
  const withoutArticle = lowered.replace(/^(?:der|die|das)\s+/u, '')
  const matchingQuery = withoutArticle || lowered
  const wholeWordType = wordTypeFromToken(matchingQuery)
  const tokens = wholeWordType
    ? [
        {
          keys: searchKeysFor(matchingQuery),
          variants: generateGermanAlternatives(matchingQuery),
          wordType: wholeWordType,
        },
      ]
    : matchingQuery
        .split(/\s+/u)
        .filter(Boolean)
        .map((token) => ({
          cefrLevel: cefrFromToken(token),
          keys: searchKeysFor(token),
          variants: generateGermanAlternatives(token),
          wordType: wordTypeFromToken(token),
        }))

  return {
    displayQuery,
    phraseKeys: phraseKeys(lowered, matchingQuery),
    separable: separableCandidates(matchingQuery),
    tokens,
  }
}

/**
 * The whole query's search keys, with and without a leading article: a
 * headword with alternatives starts with one (*der / die / das*). Wörter
 * writes an English verb without its *to* (*begin*), so a query *to begin*
 * also looks for *begin*.
 */
function phraseKeys(query: string, matchingQuery: string): string[] {
  const infinitive = /^to\s+(.+)$/u.exec(matchingQuery)
  return [
    ...new Set([
      ...searchKeysFor(matchingQuery),
      ...searchKeysFor(query),
      ...(infinitive ? searchKeysFor(infinitive[1]) : []),
    ]),
  ]
}

/** Longest separable verb written apart that search looks for, in words. */
const MAX_SEPARABLE_WORDS = 6

/**
 * *fängt morgen an*, *macht es wieder gut*: the first word as the finite
 * verb and the last word or words as its particle (*an*, *wieder gut*),
 * which together are one form of the verb (*fängt an*) whose separable
 * prefix the particle is. Two words are the form itself, which the whole
 * query already matches.
 */
function separableCandidates(query: string): SeparableCandidate[] {
  const words = query.split(/\s+/u).filter((word) => foldSearchKey(word))
  if (words.length < 3 || words.length > MAX_SEPARABLE_WORDS) return []
  const [finite] = words
  return words.slice(2).map((_, index) => {
    const particle = words.slice(index + 2)
    return {
      formKeys: searchKeysFor(`${finite} ${particle.join(' ')}`),
      prefixKey: foldSearchKey(particle.join('')),
    }
  })
}

function singleValue(value: string | string[] | undefined): {
  isCanonical: boolean
  value?: string
} {
  if (value === undefined) return { isCanonical: true }
  if (Array.isArray(value)) return { isCanonical: false }
  return { isCanonical: true, value }
}

export function toSearchQuery(
  query: string,
  page = 1,
): SearchCanonicalQuery {
  if (!query) return {}

  return {
    q: query,
    ...(page > 1 ? { page: String(page) } : {}),
  }
}

export function normalizeSearchParams(
  params: SearchParams,
): NormalizedSearchParams {
  const supportedKeys = new Set(['page', 'q'])
  let isCanonical = Object.keys(params).every((key) => supportedKeys.has(key))
  const queryValue = singleValue(params.q)
  const pageValue = singleValue(params.page)
  isCanonical &&= queryValue.isCanonical && pageValue.isCanonical

  const rawQuery = queryValue.value ?? ''
  const query = cleanUserText(rawQuery)
  if (query !== rawQuery) isCanonical = false

  let page = 1
  if (pageValue.value !== undefined) {
    if (/^[1-9]\d*$/u.test(pageValue.value)) {
      page = Number(pageValue.value)
      if (!Number.isSafeInteger(page) || page === 1) {
        page = 1
        isCanonical = false
      }
    } else {
      isCanonical = false
    }
  }

  if (!query && pageValue.value !== undefined) isCanonical = false

  return { isCanonical, page, query }
}
