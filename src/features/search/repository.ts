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

/** The match tiers, best first: search ranks by tier, then by rank. */
const HEADWORD_TIER = 0
const FORM_TIER = 1
const OTHER_TIER = 2

type RankedDoc = Pick<Word, 'headword' | 'id' | 'rank' | 'slug' | 'verb'>

interface RankedWord {
  headword: string
  id: number
  rank?: null | number
  slug: string
  tier: number
}

const notEmpty = <T>(values: T[]): boolean => values.length > 0

/** Every token matches: its key in the index, a classification or a topic. */
function tokenWhere(token: SearchToken): Where {
  const clauses: Where[] = []
  if (notEmpty(token.keys)) {
    clauses.push(
      { 'searchIndex.headwords.key': { in: token.keys } },
      { 'searchIndex.forms.key': { in: token.keys } },
      // Part of a headword: Bahn finds der Bahnhof.
      ...token.keys.map((key) => ({ 'searchIndex.headwords.key': { contains: key } })),
      ...token.variants.map((variant) => ({ 'english.meanings.meaning': { contains: variant } })),
      {
        and: [
          { 'review.banglaReviewed': { equals: true } },
          {
            or: token.variants.flatMap((variant) => [
              { 'bangla.meanings.meaning': { contains: variant } },
              { 'bangla.romanizedHelper': { contains: variant } },
            ]),
          },
        ],
      },
    )
  }
  if (token.cefrLevel) clauses.push({ cefrLevel: { equals: token.cefrLevel } })
  if (token.wordType) clauses.push({ wordType: { equals: token.wordType } })
  if (notEmpty(token.topicIDs)) clauses.push({ topicTags: { in: token.topicIDs } })
  return { or: clauses }
}

/** What each tier matches, best first; a tier with nothing to look for is left out. */
function tierWheres(query: WordSearchQuery): [number, Where][] {
  const tiers: [number, Where][] = []
  if (notEmpty(query.phraseKeys)) {
    tiers.push(
      [HEADWORD_TIER, { 'searchIndex.headwords.key': { in: query.phraseKeys } }],
      [FORM_TIER, { 'searchIndex.forms.key': { in: query.phraseKeys } }],
    )
  }
  if (notEmpty(query.tokens)) tiers.push([OTHER_TIER, { and: query.tokens.map(tokenWhere) }])
  return tiers
}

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
   * then an inflected form, then everything else that matches every token;
   * within a tier the most frequent word first. A form two words share
   * (sein) lists both.
   */
  async findWordPage(query: WordSearchQuery, page: number): Promise<PaginatedDocs<Word>> {
    const tiers = await Promise.all([
      ...tierWheres(query).map(async ([tier, where]) =>
        (await this.findRanked(where)).map((doc) => ({ ...doc, tier })),
      ),
      ...query.separable.map(async ({ formKeys, prefixKey }) =>
        (await this.findRanked({ 'searchIndex.forms.key': { in: formKeys } }))
          .filter((doc) => foldSearchKey(doc.verb?.separablePrefix ?? '').replaceAll(' ', '') === prefixKey)
          .map((doc) => ({ ...doc, tier: FORM_TIER })),
      ),
    ])
    const best = new Map<number, RankedWord>()
    for (const match of tiers.flat()) {
      const known = best.get(match.id)
      if (!known || match.tier < known.tier) best.set(match.id, match)
    }
    const ranked = [...best.values()].sort(compareRanked)

    const totalDocs = ranked.length
    const totalPages = Math.ceil(totalDocs / SEARCH_PAGE_SIZE)
    const start = (page - 1) * SEARCH_PAGE_SIZE
    const pageIDs = ranked.slice(start, start + SEARCH_PAGE_SIZE).map((match) => match.id)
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

  /** The active words matching `where`, with what ranking reads. */
  private async findRanked(where: Where): Promise<RankedDoc[]> {
    const { docs } = await this.find('words', {
      depth: 0,
      pagination: false,
      select: { headword: true, rank: true, slug: true, verb: { separablePrefix: true } },
      where: { and: [{ lifecycleStatus: { equals: 'active' } }, where] },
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
