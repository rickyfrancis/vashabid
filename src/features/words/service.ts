import type { TopicTag, Word } from '@payload-types'

import { GenderRuleRepository } from '@/features/gender-rules/repository'
import { GrammarRepository } from '@/features/grammar/repository'
import { isHiddenWord } from '@/features/learning-options/hidden-words'
import { ScenarioRepository } from '@/features/scenarios/repository'
import { TopicTagRepository } from '@/features/topics/repository'
import { cleanRows, cleanText, firstRow } from '@/lib/content'
import { cefrLevels, type CefrLevel } from '@/lib/payload/fields'
import { wordTypes, type WordType } from './constants'
import {
  linkedImportKeys,
  toMeaningsViewModel,
  type LinkedWord,
} from './meanings-view-model'
import { toPronunciationViewModel } from './pronunciation-view-model'
import { wordCoverage } from './coverage'
import {
  relationHideKeys,
  relationImportKeys,
  toRelationsViewModel,
  type RelationHiding,
} from './relations-view-model'
import { ExampleRepository } from './example-repository'
import { linkedWordIDs } from './sentence-links-view-model'
import { HiddenWordRepository, SentenceWordRepository, type SentenceWord } from './sentence-word-repository'
import { toExamplesViewModel, type ExampleHideOption } from './examples-view-model'
import { WordRepository } from './repository'
import type { HomeWordViewModel } from './types'
import type { Example, GenderRule, GrammarTopic, Scenario } from '@payload-types'
import { nounGenderRuleID, toWordForms } from './forms-view-model'
import { toVerbDetail } from './verb-view-model'
import type {
  WordBrowseCanonicalQuery,
  WordBrowseCardViewModel,
  WordBrowseFilters,
  WordBrowseResult,
  WordBrowseSearchParams,
  WordBrowseTopicViewModel,
  WordDetailBanglaViewModel,
  WordDetailLanguageViewModel,
  WordDetailGrammarViewModel,
  WordDetailScenarioViewModel,
  WordDetailPageViewModel,
  WordDetailRelatedWordViewModel,
  WordFrequencyViewModel,
} from './types'

function firstMeaning(
  rows: null | undefined | { meaning: string }[],
): string | null {
  return firstRow(rows, 'meaning')
}

export function wordFrequency(word: Word): WordFrequencyViewModel | null {
  return typeof word.rank === 'number' && typeof word.batch === 'number'
    ? { batch: word.batch, rank: word.rank }
    : null
}

function moreCommonIn(word: Word): 'spoken' | 'written' | null {
  const flag = word.measures?.registerFlag
  return flag === 'spoken' || flag === 'written' ? flag : null
}

function relationshipID(value: number | Word): number {
  return typeof value === 'number' ? value : value.id
}

export function splitGermanHeadword(word: Word): {
  article: 'das' | 'der' | 'die' | null
  headword: string
} {
  const storedHeadword = word.headword.trim()
  const article = word.wordType === 'noun' ? (word.gender ?? null) : null
  const articlePrefix = article ? `${article} ` : null
  const headword =
    articlePrefix &&
    storedHeadword.toLocaleLowerCase('de-DE').startsWith(articlePrefix)
      ? storedHeadword.slice(articlePrefix.length).trim() || storedHeadword
      : storedHeadword

  return { article, headword }
}

/** An imported word may have no English terms; it then has no meanings yet. */
function toEnglishDetail(word: Word): WordDetailLanguageViewModel {
  const meanings = cleanRows(word.english?.meanings, 'meaning')

  return {
    commonMistakes: cleanRows(word.english?.commonMistakes, 'mistake'),
    explanation: cleanText(word.english?.explanation),
    meanings,
  }
}

function toBanglaDetail(word: Word): WordDetailBanglaViewModel | null {
  if (word.review?.banglaReviewed !== true || !word.bangla) return null

  const meanings = cleanRows(word.bangla.meanings, 'meaning')
  const explanation = cleanText(word.bangla.explanation)
  const commonMistakes = cleanRows(word.bangla.commonMistakes, 'mistake')
  const pronunciationHints = cleanRows(
    word.bangla.pronunciationHints,
    'hint',
  )

  if (
    meanings.length === 0 &&
    explanation === null &&
    commonMistakes.length === 0 &&
    pronunciationHints.length === 0
  ) {
    return null
  }

  return { commonMistakes, explanation, meanings, pronunciationHints }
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

function isWordType(value: string): value is WordType {
  return wordTypes.some((wordType) => wordType === value)
}

function toTopicOption(topic: TopicTag): WordBrowseTopicViewModel | null {
  const name = topic.name.trim()
  const slug = topic.slug.trim()
  return name && slug ? { name, slug } : null
}

export function toWordBrowseQuery(
  filters: WordBrowseFilters,
): WordBrowseCanonicalQuery {
  return {
    ...(filters.level ? { level: filters.level } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.topic ? { topic: filters.topic } : {}),
    ...(filters.page > 1 ? { page: String(filters.page) } : {}),
  }
}

export function normalizeWordBrowseSearchParams(
  searchParams: WordBrowseSearchParams,
): { filters: WordBrowseFilters; isCanonical: boolean } {
  const supportedKeys = new Set(['level', 'page', 'topic', 'type'])
  let isCanonical = Object.keys(searchParams).every((key) =>
    supportedKeys.has(key),
  )
  const filters: WordBrowseFilters = { page: 1 }

  const level = readSingleValue(searchParams.level)
  if (level.value && isCefrLevel(level.value)) {
    filters.level = level.value
  } else if (level.value) {
    isCanonical = false
  }
  isCanonical &&= level.isCanonical

  const type = readSingleValue(searchParams.type)
  if (type.value && isWordType(type.value)) {
    filters.type = type.value
  } else if (type.value) {
    isCanonical = false
  }
  isCanonical &&= type.isCanonical

  const topic = readSingleValue(searchParams.topic)
  if (topic.value) filters.topic = topic.value
  isCanonical &&= topic.isCanonical

  const page = readSingleValue(searchParams.page)
  if (page.value) {
    const parsedPage = Number(page.value)
    if (
      /^\d+$/.test(page.value) &&
      Number.isSafeInteger(parsedPage) &&
      parsedPage > 0
    ) {
      filters.page = parsedPage
      if (parsedPage === 1 || String(parsedPage) !== page.value) {
        isCanonical = false
      }
    } else {
      isCanonical = false
    }
  }
  isCanonical &&= page.isCanonical

  return { filters, isCanonical }
}

export class WordService {
  constructor(
    private readonly wordRepository: Pick<
      WordRepository,
      'findPublishedByIDs' | 'findPublishedBySlug' | 'findPublishedPage'
    > = new WordRepository(),
    private readonly topicRepository: Pick<
      TopicTagRepository,
      'findForBrowse'
    > = new TopicTagRepository(),
    private readonly grammarRepository: Pick<
      GrammarRepository,
      'findPublishedByRelatedWordID'
    > = new GrammarRepository(),
    private readonly scenarioRepository: Pick<
      ScenarioRepository,
      'findPublishedByKeyWordID'
    > = new ScenarioRepository(),
    private readonly genderRuleRepository: Pick<
      GenderRuleRepository,
      'findPublishedByIDs'
    > = new GenderRuleRepository(),
    private readonly linkedWordRepository: Pick<
      WordRepository,
      'findLinkedWords'
    > = new WordRepository(),
    private readonly exampleRepository: Pick<
      ExampleRepository,
      'findPublishedByWordID'
    > = new ExampleRepository(),
    private readonly sentenceWordRepository: Pick<
      SentenceWordRepository,
      'findByIDs'
    > = new SentenceWordRepository(),
    private readonly hiddenWordRepository: Pick<
      HiddenWordRepository,
      'findHiddenImportKeys'
    > = new HiddenWordRepository(),
  ) {}

  toGrammarLink(topic: GrammarTopic): WordDetailGrammarViewModel | null {
    const name = cleanText(topic.name)
    const slug = cleanText(topic.slug)

    if (!name || !slug) return null

    return { cefrLevel: topic.cefrLevel, name, slug }
  }

  toScenarioLink(scenario: Scenario): WordDetailScenarioViewModel | null {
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

  toHomeCard(word: Word): HomeWordViewModel | null {
    const english = firstMeaning(word.english?.meanings)

    if (!word.headword.trim()) return null

    const approvedBangla =
      word.review?.banglaReviewed === true
        ? firstMeaning(word.bangla?.meanings)
        : null

    return {
      cefrLevel: word.cefrLevel,
      headword: word.headword,
      slug: word.slug,
      support: {
        bangla: approvedBangla,
        english,
      },
      wordType: word.wordType,
    }
  }

  toBrowseCard(
    word: Word,
    publishedTopics: TopicTag[],
  ): WordBrowseCardViewModel | null {
    const english = firstMeaning(word.english?.meanings)
    const storedHeadword = word.headword.trim()

    if (!storedHeadword) return null

    const { article, headword } = splitGermanHeadword(word)
    const relatedTopicIds = new Set(
      (word.topicTags ?? []).map((topic) =>
        typeof topic === 'number' ? topic : topic.id,
      ),
    )
    const topics = publishedTopics
      .filter((topic) => relatedTopicIds.has(topic.id))
      .map(toTopicOption)
      .filter((topic) => topic !== null)

    return {
      article,
      cefrEstimated: word.cefrEstimated === true,
      cefrLevel: word.cefrLevel,
      frequency: wordFrequency(word),
      headword,
      slug: word.slug,
      support: {
        bangla:
          word.review?.banglaReviewed === true
            ? firstMeaning(word.bangla?.meanings)
            : null,
        english,
      },
      topics,
      wordType: word.wordType,
    }
  }

  toRelatedWord(word: Word): WordDetailRelatedWordViewModel | null {
    const english = firstMeaning(word.english?.meanings)
    const { article, headword } = splitGermanHeadword(word)

    if (!headword) return null

    return {
      article,
      cefrLevel: word.cefrLevel,
      headword,
      slug: word.slug,
      support: {
        bangla:
          word.review?.banglaReviewed === true
            ? firstMeaning(word.bangla?.meanings)
            : null,
        english,
      },
      wordType: word.wordType,
    }
  }

  toDetailPage(
    word: Word,
    publishedTopics: TopicTag[],
    relatedWords: Word[],
    grammarTopics: GrammarTopic[] = [],
    scenarios: Scenario[] = [],
    genderRules: GenderRule[] = [],
    linkedWords: LinkedWord[] = [],
    examples: Example[] = [],
    options: ExampleHideOption = { hideVulgarAndOffensiveWords: false },
    sentenceWords: SentenceWord[] = [],
    knownWords: null | ReadonlySet<number> = null,
    relationHiding: null | RelationHiding = null,
  ): WordDetailPageViewModel | null {
    const english = toEnglishDetail(word)
    const lemma = word.lemma.trim()
    const { article, headword } = splitGermanHeadword(word)

    if (!lemma || !headword) return null

    const relatedTopicIDs = new Set(
      (word.topicTags ?? []).map((topic) =>
        typeof topic === 'number' ? topic : topic.id,
      ),
    )
    const topics = publishedTopics
      .filter((topic) => relatedTopicIDs.has(topic.id))
      .map(toTopicOption)
      .filter((topic) => topic !== null)
    const expectedRelatedIDs = (word.relatedWords ?? []).map(relationshipID)
    const relatedByID = new Map(relatedWords.map((related) => [related.id, related]))
    const seen = new Set<number>([word.id])
    const safeRelated = expectedRelatedIDs
      .map((id) => {
        if (seen.has(id)) return null
        seen.add(id)
        const related = relatedByID.get(id)
        return related ? this.toRelatedWord(related) : null
      })
      .filter((related) => related !== null)

    return {
      ...toMeaningsViewModel(word, linkedWords),
      ...toRelationsViewModel(word, linkedWords, relationHiding),
      ...toExamplesViewModel(word, examples, options, sentenceWords, knownWords),
      article,
      cefrEstimated: word.cefrEstimated === true,
      cefrLevel: word.cefrLevel,
      coverage: wordCoverage(word),
      frequency: wordFrequency(word),
      moreCommonIn: moreCommonIn(word),
      scenarios: scenarios
        .map((scenario) => this.toScenarioLink(scenario))
        .filter((scenario) => scenario !== null),
      grammar: grammarTopics
        .map((topic) => this.toGrammarLink(topic))
        .filter((topic) => topic !== null),
      headword,
      ...toPronunciationViewModel(word),
      lemma,
      ...toWordForms(word, genderRules),
      verb: toVerbDetail(word),
      relatedWords: safeRelated,
      slug: word.slug,
      support: {
        bangla: toBanglaDetail(word),
        english,
      },
      topics,
      usageLabels: [...(word.usageLabels ?? [])],
      wordType: word.wordType,
    }
  }

  /** With the visitor's or learner's learning options: "hide vulgar and offensive words" hides examples. */
  /**
   * A word's page. `knownWords`, the words the learner knows, turns on
   * comprehensible input's order and marks on the examples (#38).
   */
  async getDetailPage(
    slug: string,
    options: ExampleHideOption = { hideVulgarAndOffensiveWords: false },
    knownWords: null | ReadonlySet<number> = null,
    /** Whether the reader wants Bangla: an English reader's page carries none of the sentences' (#43). */
    { bangla = false }: { bangla?: boolean } = {},
  ): Promise<WordDetailPageViewModel | null> {
    const word = await this.wordRepository.findPublishedBySlug(slug)
    if (!word) return null

    const relatedIDs = [...new Set((word.relatedWords ?? []).map(relationshipID))]
    const importKeys = [...new Set([...linkedImportKeys(word), ...relationImportKeys(word)])]
    const genderRuleID = nounGenderRuleID(word)
    const [
      publishedTopics,
      relatedWords,
      grammarTopics,
      scenarios,
      genderRules,
      linkedWords,
      examples,
    ] =
      await Promise.all([
        this.topicRepository.findForBrowse(),
        this.wordRepository.findPublishedByIDs(relatedIDs),
        this.grammarRepository.findPublishedByRelatedWordID(word.id),
        this.scenarioRepository.findPublishedByKeyWordID(word.id),
        genderRuleID === null
          ? []
          : this.genderRuleRepository.findPublishedByIDs([genderRuleID]),
        importKeys.length > 0
          ? this.linkedWordRepository.findLinkedWords(importKeys)
          : Promise.resolve([]),
        this.exampleRepository.findPublishedByWordID(word.id, { bangla }),
      ])
    // The words the examples link to (#24), and with "hide vulgar and
    // offensive words" on, which words the relations name are hidden (#25):
    // one read each for the page.
    const relationKeys = options.hideVulgarAndOffensiveWords ? relationHideKeys(word) : []
    const [sentenceWords, hiddenRelationWords] = await Promise.all([
      this.sentenceWordRepository.findByIDs(linkedWordIDs(examples)),
      relationKeys.length > 0 ? this.hiddenWordRepository.findHiddenImportKeys(relationKeys) : Promise.resolve([]),
    ])
    const relationHiding: null | RelationHiding = options.hideVulgarAndOffensiveWords
      ? { hiddenWords: new Set(hiddenRelationWords), wordHidden: isHiddenWord(word) }
      : null

    return this.toDetailPage(
      word,
      publishedTopics,
      relatedWords,
      grammarTopics,
      scenarios,
      genderRules,
      linkedWords,
      examples,
      options,
      sentenceWords,
      knownWords,
      relationHiding,
    )
  }

  async getBrowsePage(
    searchParams: WordBrowseSearchParams,
  ): Promise<WordBrowseResult> {
    const normalized = normalizeWordBrowseSearchParams(searchParams)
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
        query: toWordBrowseQuery(normalized.filters),
      }
    }

    const result = await this.wordRepository.findPublishedPage({
      cefrLevel: normalized.filters.level,
      page: normalized.filters.page,
      topicId: selectedTopic?.id,
      wordType: normalized.filters.type,
    })
    const lastPage = result.totalPages > 0 ? result.totalPages : 1

    if (normalized.filters.page > lastPage) {
      return {
        kind: 'redirect',
        query: toWordBrowseQuery({
          ...normalized.filters,
          page: lastPage,
        }),
      }
    }

    return {
      kind: 'page',
      page: {
        filters: normalized.filters,
        options: {
          levels: cefrLevels,
          topics: topicOptions,
          wordTypes,
        },
        pagination: {
          hasNextPage: result.hasNextPage,
          hasPrevPage: result.hasPrevPage,
          page: normalized.filters.page,
          totalDocs: result.totalDocs,
          totalPages: result.totalPages,
        },
        words: result.docs
          .map((word) => this.toBrowseCard(word, publishedTopics))
          .filter((word) => word !== null),
      },
    }
  }
}
