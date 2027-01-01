import type { TopicTag, Word } from '@payload-types'

import { cleanText } from '@/lib/content'
import type { WordUsageLabel } from './constants'
import { withoutRelationFields } from './relations-view-model'
import { toTopicOptions } from './topic-options'
import type { WordBrowseTopicViewModel } from './types'

/** A synonym or antonym as the word page shows it. */
export interface WordDetailSynonymViewModel {
  flagged: boolean
  /** The list word's page, or null for a plain term. */
  slug: null | string
  term: string
  usageLabels: WordUsageLabel[]
}

/** One meaning of a word, in Wörter's order. */
export interface WordDetailMeaningViewModel {
  antonyms: WordDetailSynonymViewModel[]
  definitionGerman: null | string
  englishGloss: null | string
  englishTerms: string[]
  homograph: null | number
  meaningId: string
  qualifier: null | string
  synonyms: WordDetailSynonymViewModel[]
  /** The topics of this meaning alone (#235). */
  topics: WordBrowseTopicViewModel[]
  usageLabels: WordUsageLabel[]
}

export interface WordDetailMeaningsViewModel {
  meanings: WordDetailMeaningViewModel[]
  /** The word's top synonyms and antonyms. */
  topSynonyms: {
    antonyms: WordDetailSynonymViewModel[]
    synonyms: WordDetailSynonymViewModel[]
  }
  /** Synonyms and antonyms of the word as a whole, not of one meaning. */
  wordSynonyms: {
    antonyms: WordDetailSynonymViewModel[]
    synonyms: WordDetailSynonymViewModel[]
  }
}

/** A list word a synonym can link to: what the repository reads. */
export type LinkedWord = Pick<Word, 'id' | 'importKey' | 'slug'>

interface SynonymRow {
  flagged?: boolean | null
  kind?: null | string
  linkedWord?: null | string
  term?: null | string
  usageLabels?: null | readonly string[]
}

function synonymRows(word: Word): SynonymRow[] {
  return [...(word.synonyms ?? []), ...(word.topSynonyms ?? [])]
}

/** The import keys of the list words a word's synonyms name, each once. */
export function linkedImportKeys(word: Word): string[] {
  const keys = synonymRows(word)
    .map((row) => cleanText(row.linkedWord))
    .filter((key): key is string => key !== null)
  return [...new Set(keys)]
}

type StoredMeaning = NonNullable<Word['meanings']>[number]

/**
 * The meanings the word page shows, in order: a meaning without a German
 * definition, English gloss or English term is left out. The meanings section
 * and the examples' meaning numbers both count these.
 */
export function shownMeanings(word: Pick<Word, 'meanings'>): StoredMeaning[] {
  return (word.meanings ?? []).filter(
    (meaning) =>
      cleanText(meaning.definitionGerman) !== null ||
      cleanText(meaning.englishGloss) !== null ||
      (meaning.englishTerms ?? []).some((row) => cleanText(row.term) !== null),
  )
}

/**
 * A word's meanings and synonyms for its page. A synonym belongs to the
 * meaning its meaning id names; one without (or of a meaning no longer
 * there) counts as word-level, so no synonym is lost. A synonym links to its
 * list word only while that word is published and active (`linkedWords`
 * holds only those) and is not the word itself; otherwise it stays a plain
 * term. A meaning names those of its topics that are published, in their order.
 */
export function toMeaningsViewModel(
  word: Word,
  linkedWords: readonly LinkedWord[],
  publishedTopics: readonly TopicTag[],
): WordDetailMeaningsViewModel {
  const slugs = new Map(
    linkedWords
      .filter((linked) => linked.id !== word.id && linked.importKey)
      .map((linked) => [linked.importKey as string, linked.slug]),
  )
  const toSynonym = (row: SynonymRow): WordDetailSynonymViewModel | null => {
    const term = cleanText(row.term)
    if (!term) return null
    const linkedWord = cleanText(row.linkedWord)
    return {
      flagged: row.flagged === true,
      slug: linkedWord ? (slugs.get(linkedWord) ?? null) : null,
      term,
      usageLabels: [...((row.usageLabels ?? []) as WordUsageLabel[])],
    }
  }
  const ofKind = (rows: readonly SynonymRow[] | null | undefined, kind: 'antonym' | 'synonym') =>
    (rows ?? [])
      .filter((row) => (row.kind ?? 'synonym') === kind)
      .map(toSynonym)
      .filter((synonym) => synonym !== null)

  const synonymsByMeaning = new Map<string, SynonymRow[]>()
  const wordLevel: SynonymRow[] = []
  const meaningIds = new Set((word.meanings ?? []).map((meaning) => meaning.meaningId))
  for (const row of word.synonyms ?? []) {
    const meaningId = cleanText(row.meaningId)
    if (meaningId && meaningIds.has(meaningId)) {
      synonymsByMeaning.set(meaningId, [...(synonymsByMeaning.get(meaningId) ?? []), row])
    } else {
      wordLevel.push(row)
    }
  }

  const meanings = shownMeanings(word).map((meaning): WordDetailMeaningViewModel => {
      const synonyms = synonymsByMeaning.get(meaning.meaningId ?? '')
      const definitionGerman = cleanText(meaning.definitionGerman)
      const englishGloss = cleanText(meaning.englishGloss)
      const englishTerms = (meaning.englishTerms ?? [])
        .map((row) => cleanText(row.term))
        .filter((term): term is string => term !== null)
      return {
        antonyms: ofKind(synonyms, 'antonym'),
        definitionGerman,
        englishGloss,
        englishTerms,
        homograph: meaning.homograph ?? null,
        meaningId: meaning.meaningId ?? '',
        qualifier: cleanText(meaning.qualifier),
        synonyms: ofKind(synonyms, 'synonym'),
        topics: toTopicOptions(meaning.topicTags, publishedTopics),
        usageLabels: [...(meaning.usageLabels ?? [])],
      }
    })

  return {
    meanings,
    topSynonyms: {
      antonyms: ofKind(word.topSynonyms, 'antonym'),
      synonyms: ofKind(word.topSynonyms, 'synonym'),
    },
    wordSynonyms: {
      antonyms: ofKind(wordLevel, 'antonym'),
      synonyms: ofKind(wordLevel, 'synonym'),
    },
  }
}

/**
 * Leaves a word's meaning fields out of a query. A word has dozens of
 * meanings and hundreds of synonyms; only its own page shows them, so lists,
 * search and the translator's index read words without them.
 */
export const withoutMeaningFields = {
  meanings: false,
  synonyms: false,
  topSynonyms: false,
  // Its detailed word types (#236) likewise.
  detailedWordTypes: false,
  // A word's relations (#25): only its page shows them too.
  ...withoutRelationFields,
} as const
