import type { Example, GrammarExercise, GrammarTopic, Scenario, TopicTag, Word } from '@payload-types'

import { toExplanationCredit } from '@/features/credits/view-model'
import { ScenarioRepository } from '@/features/scenarios/repository'
import { TopicTagRepository } from '@/features/topics/repository'
import { WordRepository } from '@/features/words/repository'
import { WordService } from '@/features/words/service'
import { cleanRows, cleanText } from '@/lib/content'
import {
  cefrLevels,
  isRichTextEmpty,
  richTextToPlainText,
  type CefrLevel,
} from '@/lib/payload/fields'
import type { RichTextValue } from '@/lib/payload/fields'
import { GrammarExerciseRepository } from './exercises/repository'
import { toGrammarExerciseSets } from './exercises/view-model'
import { linkedWordIDs } from '@/features/words/sentence-links-view-model'
import { SentenceWordRepository, type SentenceWord } from '@/features/words/sentence-word-repository'
import type { LearningOptions } from '@/features/learning-options/options'
import { GrammarExampleRepository } from './examples/repository'

type HideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>
import { toGrammarTopicExamples } from './examples/view-model'
import { exerciseWordsOf, type ExerciseWordsPort } from './exercises/stored-exercise-words'
import {
  arrangeExerciseSets,
  sentenceWordIds,
  toGrammarPathTopic,
  type GrammarPathLens,
} from './grammar-path-view'
import { GrammarRepository } from './repository'
import type {
  GrammarBrowseCanonicalQuery,
  GrammarBrowseCardViewModel,
  GrammarBrowseFilters,
  GrammarBrowseResult,
  GrammarBrowseSearchParams,
  GrammarDetailLanguageViewModel,
  GrammarExplanationViewModel,
  GrammarDetailPageViewModel,
  GrammarDetailScenarioViewModel,
  GrammarLinkViewModel,
  GrammarOutsideLinkViewModel,
  GrammarPrerequisiteViewModel,
} from './types'
import type { WordBrowseTopicViewModel } from '@/features/words/types'

function relationshipID(value: number | { id: number }): number {
  return typeof value === 'number' ? value : value.id
}

/**
 * A topic's prerequisites, in its order, among the given published topics;
 * an unpublished or archived prerequisite is left out.
 */
function toPrerequisites(
  topic: GrammarTopic,
  published: GrammarTopic[],
): GrammarPrerequisiteViewModel[] {
  const byID = new Map(published.map((candidate) => [candidate.id, candidate]))
  return [...new Set((topic.prerequisites ?? []).map(relationshipID))]
    .map((id) => {
      const prerequisite = byID.get(id)
      const englishTitle = cleanText(prerequisite?.englishTitle)
      const slug = cleanText(prerequisite?.slug)
      return prerequisite && englishTitle && slug
        ? { cefrLevel: prerequisite.cefrLevel, englishTitle, slug }
        : null
    })
    .filter((prerequisite) => prerequisite !== null)
}

/** Outside links that are web links; anything else is left out. */
function toOutsideLinks(topic: GrammarTopic): GrammarOutsideLinkViewModel[] {
  return (topic.links ?? [])
    .map((link) => {
      const url = cleanText(link.url)
      if (!url || !/^https?:\/\//i.test(url)) return null
      return { title: cleanText(link.title) || url, url }
    })
    .filter((link) => link !== null)
}

function explanationsOf(
  rows: NonNullable<GrammarTopic['english']>['explanations'],
): GrammarExplanationViewModel[] {
  return (rows ?? []).flatMap((row) => {
    const text = richText(row.explanation)
    return text ? [{ credit: toExplanationCredit(row), text }] : []
  })
}

function richText(value: unknown): RichTextValue | null {
  if (value === null || value === undefined) return null
  return isRichTextEmpty(value) ? null : (value as RichTextValue)
}

const SUMMARY_LENGTH = 180

/**
 * Browse and search cards show a short gloss rather than the full explanation,
 * so rich text is flattened and clipped on a word boundary.
 */
function summarize(value: RichTextValue): string {
  const text = richTextToPlainText(value)
  if (text.length <= SUMMARY_LENGTH) return text

  const clipped = text.slice(0, SUMMARY_LENGTH)
  const lastSpace = clipped.lastIndexOf(' ')

  return `${(lastSpace > 0 ? clipped.slice(0, lastSpace) : clipped).trimEnd()}…`
}

function readSingleValue(
  value: string | string[] | undefined,
): { isCanonical: boolean; value?: string } {
  if (value === undefined) return { isCanonical: true }
  if (Array.isArray(value)) return { isCanonical: false }

  const trimmed = value.trim()
  return trimmed && trimmed === value
    ? { isCanonical: true, value }
    : { isCanonical: false }
}

function isCefrLevel(value: string): value is CefrLevel {
  return cefrLevels.some((level) => level === value)
}

function toTopicOption(topic: TopicTag): WordBrowseTopicViewModel | null {
  const name = topic.name.trim()
  const slug = topic.slug.trim()
  return name && slug ? { name, slug } : null
}

function resolveTopics(
  topic: GrammarTopic,
  publishedTopics: TopicTag[],
): WordBrowseTopicViewModel[] {
  const relatedIDs = new Set(
    (topic.topicTags ?? []).map((tag) =>
      typeof tag === 'number' ? tag : tag.id,
    ),
  )

  return publishedTopics
    .filter((candidate) => relatedIDs.has(candidate.id))
    .map(toTopicOption)
    .filter((candidate) => candidate !== null)
}

/**
 * Bangla is only ever exposed once the independent Bangla review flag is set,
 * matching the rule already applied to words.
 */
function isBanglaApproved(topic: GrammarTopic): boolean {
  return topic.review?.banglaReviewed === true
}

function toEnglishSupport(
  topic: GrammarTopic,
): GrammarDetailLanguageViewModel | null {
  const explanations = explanationsOf(topic.english?.explanations)
  if (explanations.length === 0) return null

  return {
    commonMistakes: cleanRows(topic.english?.commonMistakes, 'mistake'),
    explanations,
  }
}

function toBanglaSupport(
  topic: GrammarTopic,
): GrammarDetailLanguageViewModel | null {
  if (!isBanglaApproved(topic) || !topic.bangla) return null

  const explanation = richText(topic.bangla.explanation)
  const commonMistakes = cleanRows(topic.bangla.commonMistakes, 'mistake')

  if (!explanation && commonMistakes.length === 0) return null

  return { commonMistakes, explanations: explanation ? [{ credit: null, text: explanation }] : [] }
}

export function toGrammarBrowseQuery(
  filters: GrammarBrowseFilters,
): GrammarBrowseCanonicalQuery {
  return {
    ...(filters.level ? { level: filters.level } : {}),
    ...(filters.topic ? { topic: filters.topic } : {}),
  }
}

export function normalizeGrammarBrowseSearchParams(
  searchParams: GrammarBrowseSearchParams,
): { filters: GrammarBrowseFilters; isCanonical: boolean } {
  // The list holds every topic on one page, so a page is not a filter.
  const supportedKeys = new Set(['level', 'topic'])
  let isCanonical = Object.keys(searchParams).every((key) =>
    supportedKeys.has(key),
  )
  const filters: GrammarBrowseFilters = {}

  const level = readSingleValue(searchParams.level)
  if (level.value && isCefrLevel(level.value)) {
    filters.level = level.value
  } else if (level.value) {
    isCanonical = false
  }
  isCanonical &&= level.isCanonical

  const topic = readSingleValue(searchParams.topic)
  if (topic.value) filters.topic = topic.value
  isCanonical &&= topic.isCanonical

  return { filters, isCanonical }
}

export class GrammarService {
  constructor(
    private readonly grammarRepository: Pick<
      GrammarRepository,
      | 'findPublishedByIDs'
      | 'findPublishedBySlug'
      | 'findPublishedForBrowse'
      | 'findPublishedTitles'
    > = new GrammarRepository(),
    private readonly topicRepository: Pick<
      TopicTagRepository,
      'findForBrowse'
    > = new TopicTagRepository(),
    private readonly wordRepository: Pick<
      WordRepository,
      'findPublishedByIDs'
    > = new WordRepository(),
    private readonly wordService: Pick<
      WordService,
      'toRelatedWord'
    > = new WordService(),
    private readonly scenarioRepository: Pick<
      ScenarioRepository,
      'findPublishedByGrammarTopicID'
    > = new ScenarioRepository(),
    private readonly exerciseRepository: Pick<
      GrammarExerciseRepository,
      'findPublishedByTopicID'
    > = new GrammarExerciseRepository(),
    private readonly exampleRepository: Pick<
      GrammarExampleRepository,
      'findPublishedByGrammarTopicID'
    > = new GrammarExampleRepository(),
    private readonly sentenceWordRepository: Pick<
      SentenceWordRepository,
      'findByIDs'
    > = new SentenceWordRepository(),
    /** The words each exercise uses, for the grammar path's sorting (linked when the page is read). */
    private readonly exerciseWords: ExerciseWordsPort = exerciseWordsOf,
  ) {}

  toScenarioLink(scenario: Scenario): GrammarDetailScenarioViewModel | null {
    const title = cleanText(scenario.title)
    const slug = cleanText(scenario.slug)

    if (!title || !slug) return null

    return {
      cefrLevel: scenario.cefrLevel,
      situationType: scenario.situationType,
      slug,
      title,
    }
  }

  toGrammarLink(topic: GrammarTopic): GrammarLinkViewModel | null {
    const name = cleanText(topic.name)
    const slug = cleanText(topic.slug)

    if (!name || !slug) return null

    return { cefrLevel: topic.cefrLevel, name, slug }
  }

  toBrowseCard(
    topic: GrammarTopic,
    publishedTopics: TopicTag[],
    /** The published topics' titles; without them, prerequisites are not resolved. */
    publishedGrammarTopics?: GrammarTopic[],
    /** The grammar path, when the option is on: each card gets its mark. */
    path?: GrammarPathLens | null,
  ): GrammarBrowseCardViewModel | null {
    const name = cleanText(topic.name)
    const englishTitle = cleanText(topic.englishTitle)
    const slug = cleanText(topic.slug)
    const summary = cleanText(topic.summary)

    if (!name || !englishTitle || !slug || !summary) return null

    const bangla = isBanglaApproved(topic)
      ? richText(topic.bangla?.explanation)
      : null

    return {
      category: cleanText(topic.category) || null,
      cefrLevel: topic.cefrLevel,
      englishTitle,
      mark: path ? path.markOf(topic.id) : null,
      name,
      order: topic.order ?? null,
      prerequisites: publishedGrammarTopics
        ? toPrerequisites(topic, publishedGrammarTopics)
        : null,
      slug,
      support: {
        bangla: bangla ? summarize(bangla) : null,
        english: summary,
      },
      topics: resolveTopics(topic, publishedTopics),
    }
  }

  toDetailPage(
    topic: GrammarTopic,
    publishedTopics: TopicTag[],
    relatedWords: Word[],
    scenarios: Scenario[] = [],
    prerequisites: GrammarTopic[] = [],
    exercises: GrammarExercise[] = [],
    grammarExamples: Example[] = [],
    options: HideOption = { hideVulgarAndOffensiveWords: false },
    sentenceWords: SentenceWord[] = [],
    path: GrammarPathLens | null = null,
    /** The words each exercise uses; only read with the grammar path. */
    exerciseWordIds: ReadonlyMap<number, readonly number[]> = new Map(),
  ): GrammarDetailPageViewModel | null {
    const shownExamples = toGrammarTopicExamples(
      grammarExamples,
      options,
      sentenceWords,
      path ? (ordered) => path.withinVocabularyFirst(ordered, sentenceWordIds) : undefined,
    )
    const sets = toGrammarExerciseSets(exercises)
    const exerciseSets = path ? arrangeExerciseSets(path, sets, exerciseWordIds) : sets
    const english = toEnglishSupport(topic)
    const name = cleanText(topic.name)
    const englishTitle = cleanText(topic.englishTitle)
    const slug = cleanText(topic.slug)
    const summary = cleanText(topic.summary)

    if (!english || !name || !englishTitle || !slug || !summary) return null

    const approvedBangla = isBanglaApproved(topic)
    const examples = (topic.examples ?? [])
      .map((example) => {
        const germanSentence = cleanText(example.germanSentence)
        const englishExplanation = cleanText(example.englishExplanation)
        if (!germanSentence || !englishExplanation) return null

        return {
          germanSentence,
          support: {
            bangla: approvedBangla
              ? cleanText(example.banglaExplanation)
              : null,
            english: englishExplanation,
          },
        }
      })
      .filter((example) => example !== null)

    const expectedIDs = (topic.relatedWords ?? []).map(relationshipID)
    const wordsByID = new Map(relatedWords.map((word) => [word.id, word]))
    const seen = new Set<number>()
    const safeRelated = expectedIDs
      .map((id) => {
        if (seen.has(id)) return null
        seen.add(id)
        const word = wordsByID.get(id)
        return word ? this.wordService.toRelatedWord(word) : null
      })
      .filter((word) => word !== null)

    return {
      category: cleanText(topic.category) || null,
      cefrLevel: topic.cefrLevel,
      englishTitle,
      examples,
      exerciseSets,
      grammarExamples: shownExamples.examples,
      hiddenGrammarExamples: shownExamples.hidden,
      firstBatch: topic.firstBatch ?? null,
      grammarPath: path ? toGrammarPathTopic(path, topic.id, sets) : null,
      links: toOutsideLinks(topic),
      name,
      order: topic.order ?? null,
      prerequisites: toPrerequisites(topic, prerequisites),
      relatedWords: safeRelated,
      scenarios: scenarios
        .map((scenario) => this.toScenarioLink(scenario))
        .filter((scenario) => scenario !== null),
      sentenceShare: topic.sentenceShare ?? null,
      slug,
      summary,
      support: {
        bangla: toBanglaSupport(topic),
        english,
      },
      topics: resolveTopics(topic, publishedTopics),
    }
  }

  async getDetailPage(
    slug: string,
    options: HideOption = { hideVulgarAndOffensiveWords: false },
    /** The grammar path, when the option is on: marks and sorting. */
    path: GrammarPathLens | null = null,
  ): Promise<GrammarDetailPageViewModel | null> {
    const topic = await this.grammarRepository.findPublishedBySlug(slug)
    if (!topic) return null

    const relatedIDs = [
      ...new Set((topic.relatedWords ?? []).map(relationshipID)),
    ]
    const prerequisiteIDs = [
      ...new Set((topic.prerequisites ?? []).map(relationshipID)),
    ]
    const [publishedTopics, relatedWords, scenarios, prerequisites, exercises, grammarExamples] =
      await Promise.all([
        this.topicRepository.findForBrowse(),
        this.wordRepository.findPublishedByIDs(relatedIDs),
        this.scenarioRepository.findPublishedByGrammarTopicID(topic.id),
        this.grammarRepository.findPublishedByIDs(prerequisiteIDs),
        this.exerciseRepository.findPublishedByTopicID(topic.id),
        this.exampleRepository.findPublishedByGrammarTopicID(topic.id),
      ])
    // The words the topic's examples link to (#24): one read for the page.
    // With the grammar path on, the exercises' words too (sorting): the two reads run together.
    const [sentenceWords, exerciseWordIds] = await Promise.all([
      this.sentenceWordRepository.findByIDs(linkedWordIDs(grammarExamples)),
      path
        ? this.exerciseWords(toGrammarExerciseSets(exercises).flatMap((set) => set.exercises))
        : Promise.resolve(new Map<number, number[]>()),
    ])

    return this.toDetailPage(
      topic,
      publishedTopics,
      relatedWords,
      scenarios,
      prerequisites,
      exercises,
      grammarExamples,
      options,
      sentenceWords,
      path,
      exerciseWordIds,
    )
  }

  async getBrowsePage(
    searchParams: GrammarBrowseSearchParams,
    /** The grammar path, when the option is on: each topic gets its mark. */
    path: GrammarPathLens | null = null,
  ): Promise<GrammarBrowseResult> {
    const normalized = normalizeGrammarBrowseSearchParams(searchParams)
    const publishedTopics = await this.topicRepository.findForBrowse()
    const topicOptions = publishedTopics
      .map(toTopicOption)
      .filter((topic) => topic !== null)
    const selectedTopic = normalized.filters.topic
      ? publishedTopics.find(
          (topic) => topic.slug === normalized.filters.topic,
        )
      : undefined

    if (normalized.filters.topic && !selectedTopic) {
      delete normalized.filters.topic
      normalized.isCanonical = false
    }

    if (!normalized.isCanonical) {
      return {
        kind: 'redirect',
        query: toGrammarBrowseQuery(normalized.filters),
      }
    }

    const [docs, titles] = await Promise.all([
      this.grammarRepository.findPublishedForBrowse({
        cefrLevel: normalized.filters.level,
        topicId: selectedTopic?.id,
      }),
      this.grammarRepository.findPublishedTitles(),
    ])
    const topics = docs
      .map((topic) => this.toBrowseCard(topic, publishedTopics, titles, path))
      .filter((topic) => topic !== null)

    return {
      kind: 'page',
      page: {
        count: topics.length,
        filters: normalized.filters,
        options: {
          levels: cefrLevels,
          topics: topicOptions,
        },
        topics,
      },
    }
  }
}
