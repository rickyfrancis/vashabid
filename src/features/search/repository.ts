import { withoutMeaningFields } from '@/features/words/meanings-view-model'
import type { GrammarTopic, Scenario, TopicTag, Word } from '@payload-types'
import type { PaginatedDocs, Where } from 'payload'

import { findPublished } from '@/lib/payload'
import { richTextToPlainText } from '@/lib/payload/fields'
import { foldSearchKey } from './search-keys'
import { SEARCH_PAGE_SIZE, type SearchToken, type WordSearchQuery } from './types'

function normalized(values: string[]): string[] {
  return values
    .filter((value) => value.length > 0)
    .map((value) => value.normalize('NFC').toLocaleLowerCase('de-DE'))
}

/**
 * Grammar topics are searchable through their German and English titles,
 * their category and their summary. Wörter's explanations are long textbook
 * chapters that mention almost every common word, so they are not searched.
 * Bangla is only searchable once the independent Bangla review flag is set,
 * so pending translations cannot be discovered indirectly.
 */
function grammarSearchableText(topic: GrammarTopic): string[] {
  const values = [
    topic.name,
    topic.englishTitle ?? '',
    topic.slug,
    topic.category ?? '',
    topic.summary ?? '',
  ]

  if (topic.review?.banglaReviewed === true && topic.bangla) {
    values.push(richTextToPlainText(topic.bangla.explanation))
  }

  return normalized(values)
}

/**
 * Scenarios are searchable through their German title, their learner goal, the
 * flattened English explanation, and every German dialogue line. Bangla is only
 * searchable once the independent Bangla review flag is set, so pending
 * translations cannot be discovered indirectly.
 */
function scenarioSearchableText(scenario: Scenario): string[] {
  const values = [
    scenario.title,
    scenario.slug,
    scenario.learnerGoal,
    richTextToPlainText(scenario.english?.explanation),
    ...(scenario.dialogue ?? []).map((line) => line.germanLine),
  ]

  if (scenario.review?.banglaReviewed === true && scenario.bangla) {
    values.push(richTextToPlainText(scenario.bangla.explanation))
  }

  return normalized(values)
}

function relationshipID(value: number | TopicTag): number {
  return typeof value === 'number' ? value : value.id
}

export function matchesGrammarSearchToken(
  topic: GrammarTopic,
  token: SearchToken,
): boolean {
  const textMatches = token.variants.some((variant) =>
    grammarSearchableText(topic).some((value) => value.includes(variant)),
  )
  const cefrMatches = token.cefrLevel === topic.cefrLevel
  const expectedTopics = new Set(token.topicIDs)
  const topicMatches = (topic.topicTags ?? []).some((tag) =>
    expectedTopics.has(relationshipID(tag)),
  )

  return textMatches || cefrMatches || topicMatches
}

export function matchesScenarioSearchToken(
  scenario: Scenario,
  token: SearchToken,
): boolean {
  const textMatches = token.variants.some((variant) =>
    scenarioSearchableText(scenario).some((value) => value.includes(variant)),
  )
  const cefrMatches = token.cefrLevel === scenario.cefrLevel
  const expectedTopics = new Set(token.topicIDs)
  const topicMatches = (scenario.topicTags ?? []).some((tag) =>
    expectedTopics.has(relationshipID(tag)),
  )

  return textMatches || cefrMatches || topicMatches
}

/** The exact tiers, best first: search ranks by tier, then by rank. */
const HEADWORD_TIER = 0
const FORM_TIER = 1
const MEANING_TIER = 2

type RankedDoc = Pick<Word, 'headword' | 'id' | 'rank' | 'slug' | 'verb'>

interface RankedWord extends RankedDoc {
  tier: number
}

type IndexArray = 'forms' | 'headwords' | 'meanings'

const notEmpty = <T>(values: T[]): boolean => values.length > 0

const active: Where = { lifecycleStatus: { equals: 'active' } }

/**
 * Keys in one array of the search index. A query names one array at a
 * time: Payload joins every array a `where` names, and three at once
 * multiply each word's rows by the hundred.
 */
const inIndex = (array: IndexArray, keys: string[]): Where => ({
  [`searchIndex.${array}.key`]: { in: keys },
})

/** Postgres reads `%` and `_` in a `contains` as wildcards. */
const literal = (key: string): string => key.replace(/[%_\\]/gu, '')

/** Most frequent first (no rank last), as the database sorts the rest. */
const RANK_ORDER = ['rank', 'headword', 'slug']

/** Best tier first; within a tier the most frequent word (lowest rank) first. */
function compareRanked(left: RankedWord, right: RankedWord): number {
  return (
    left.tier - right.tier ||
    (left.rank ?? Number.MAX_SAFE_INTEGER) - (right.rank ?? Number.MAX_SAFE_INTEGER) ||
    left.headword.localeCompare(right.headword, 'de') ||
    left.slug.localeCompare(right.slug)
  )
}

/** The fields a search result card reads: no meanings, no search index. */
const resultFields = { ...withoutMeaningFields, searchIndex: false } as const

export class SearchRepository {
  constructor(private readonly find = findPublished) {}

  /**
   * The words matching a query, ranked: an exact headword or lemma first,
   * then an inflected form (a separable verb written apart included), then
   * a support-language term (as a whole word); then every other word that
   * matches every token (part of a headword, a CEFR level, a word type, a
   * topic). Within each, the most frequent word first. A form two words
   * share (sein) lists both.
   *
   * The exact matches are few and read whole; the rest can be thousands
   * (nouns), so only its slice of the page is read, sorted by the database.
   */
  async findWordPage(query: WordSearchQuery, page: number): Promise<PaginatedDocs<Word>> {
    const exact = await this.exactMatches(query)
    const start = (page - 1) * SEARCH_PAGE_SIZE
    const exactOnPage = exact.slice(start, start + SEARCH_PAGE_SIZE)
    const rest = await this.restWhere(query, exact.map((match) => match.id))
    const restOnPage = await this.rankedSlice(
      rest,
      Math.max(0, start - exact.length),
      SEARCH_PAGE_SIZE - exactOnPage.length,
    )

    const totalDocs = exact.length + restOnPage.total
    const totalPages = Math.ceil(totalDocs / SEARCH_PAGE_SIZE)
    const pageIDs = [...exactOnPage.map((match) => match.id), ...restOnPage.ids]
    const docs = pageIDs.length === 0 ? [] : await this.wordsByID(pageIDs)

    return {
      docs,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0,
      limit: SEARCH_PAGE_SIZE,
      nextPage: page < totalPages ? page + 1 : null,
      page,
      pagingCounter: start + 1,
      prevPage: page > 1 && totalPages > 0 ? page - 1 : null,
      totalDocs,
      totalPages,
    }
  }

  /** The whole query as a headword, a form or a term: each word in its best tier, ranked. */
  private async exactMatches(query: WordSearchQuery): Promise<RankedWord[]> {
    const tiers: [number, Where][] = notEmpty(query.phraseKeys)
      ? [
          [HEADWORD_TIER, inIndex('headwords', query.phraseKeys)],
          [FORM_TIER, inIndex('forms', query.phraseKeys)],
          [MEANING_TIER, inIndex('meanings', query.phraseKeys)],
        ]
      : []
    const matches = await Promise.all([
      ...tiers.map(async ([tier, where]) => (await this.findRanked(where)).map((doc) => ({ ...doc, tier }))),
      ...query.separable.map(async ({ formKeys, prefixKey }) =>
        (await this.findRanked(inIndex('forms', formKeys)))
          .filter((doc) => foldSearchKey(doc.verb?.separablePrefix ?? '').replaceAll(' ', '') === prefixKey)
          .map((doc) => ({ ...doc, tier: FORM_TIER })),
      ),
    ])
    const best = new Map<number, RankedWord>()
    for (const match of matches.flat()) {
      const known = best.get(match.id)
      if (!known || match.tier < known.tier) best.set(match.id, match)
    }
    return [...best.values()].sort(compareRanked)
  }

  /**
   * Every token matches, apart from the exact matches: each token as plain
   * columns (the words its forms and terms belong to, by id; its CEFR level,
   * word type, topics) and the headword array alone (the headword, or part
   * of it: Bahn finds der Bahnhof). Null when there is no token.
   */
  private async restWhere(query: WordSearchQuery, exactIDs: number[]): Promise<null | Where> {
    if (!notEmpty(query.tokens)) return null
    // One token's forms and terms are the whole query's: already exact matches.
    const lookUpIndex = query.tokens.length > 1
    const tokens = await Promise.all(query.tokens.map((token) => this.tokenWhere(token, lookUpIndex)))
    return {
      and: [...tokens, ...(notEmpty(exactIDs) ? [{ id: { not_in: exactIDs } }] : [])],
    }
  }

  private async tokenWhere(token: SearchToken, lookUpIndex: boolean): Promise<Where> {
    const clauses: Where[] = []
    if (notEmpty(token.keys)) {
      if (lookUpIndex) {
        const ids = (
          await Promise.all([
            this.findRanked(inIndex('forms', token.keys)),
            this.findRanked(inIndex('meanings', token.keys)),
          ])
        )
          .flat()
          .map((doc) => doc.id)
        if (notEmpty(ids)) clauses.push({ id: { in: [...new Set(ids)] } })
      }
      clauses.push(
        inIndex('headwords', token.keys),
        ...token.keys
          .map(literal)
          .filter(Boolean)
          .map((key) => ({ 'searchIndex.headwords.key': { contains: key } })),
      )
    }
    if (token.cefrLevel) clauses.push({ cefrLevel: { equals: token.cefrLevel } })
    if (token.wordType) clauses.push({ wordType: { equals: token.wordType } })
    if (notEmpty(token.topicIDs)) clauses.push({ topicTags: { in: token.topicIDs } })
    return { or: clauses }
  }

  /** `count` ids of the words matching `where` from `offset` on, by rank, and how many match. */
  private async rankedSlice(
    where: null | Where,
    offset: number,
    count: number,
  ): Promise<{ ids: number[]; total: number }> {
    if (!where) return { ids: [], total: 0 }
    const read = (page: number) =>
      this.find('words', {
        depth: 0,
        limit: SEARCH_PAGE_SIZE,
        page,
        select: { rank: true },
        sort: RANK_ORDER,
        where: { and: [active, where] },
      })
    const page = Math.floor(offset / SEARCH_PAGE_SIZE) + 1
    const within = offset % SEARCH_PAGE_SIZE
    const first = await read(page)
    const docs = [...first.docs]
    if (count > 0 && within + count > SEARCH_PAGE_SIZE && first.hasNextPage) {
      docs.push(...(await read(page + 1)).docs)
    }
    return {
      ids: docs.slice(within, within + count).map((doc) => doc.id as number),
      total: first.totalDocs,
    }
  }

  /** The active words matching `where`, with what ranking reads. */
  private async findRanked(where: Where): Promise<RankedDoc[]> {
    const { docs } = await this.find('words', {
      depth: 0,
      pagination: false,
      select: { headword: true, rank: true, slug: true, verb: { separablePrefix: true } },
      where: { and: [active, where] },
    })
    return docs as RankedDoc[]
  }

  /** The result cards' words, in the order of `ids`. */
  private async wordsByID(ids: number[]): Promise<Word[]> {
    const { docs } = await this.find('words', {
      depth: 0,
      pagination: false,
      select: resultFields,
      where: { id: { in: ids } },
    })
    const byID = new Map((docs as Word[]).map((doc) => [doc.id, doc]))
    return ids.map((id) => byID.get(id)).filter((doc) => doc !== undefined)
  }

  async findGrammarMatches(
    tokens: SearchToken[],
    limit: number,
  ): Promise<GrammarTopic[]> {
    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      pagination: false,
      select: {
        bangla: true,
        category: true,
        cefrLevel: true,
        englishTitle: true,
        name: true,
        order: true,
        review: true,
        slug: true,
        summary: true,
        topicTags: true,
      },
      sort: ['order', 'slug'],
    })

    return (docs as GrammarTopic[])
      .filter((topic) =>
        tokens.every((token) => matchesGrammarSearchToken(topic, token)),
      )
      .slice(0, limit)
  }

  async findScenarioMatches(
    tokens: SearchToken[],
    limit: number,
  ): Promise<Scenario[]> {
    const { docs } = await this.find('scenarios', {
      depth: 0,
      pagination: false,
      sort: ['cefrLevel', 'title', 'slug'],
    })

    return (docs as Scenario[])
      .filter((scenario) =>
        tokens.every((token) => matchesScenarioSearchToken(scenario, token)),
      )
      .slice(0, limit)
  }
}
