import type { Example, Word } from '@payload-types'

import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { linkedWordIDs, sentenceSegments, wordsInSentence } from '@/features/words/sentence-links-view-model'
import { SentenceWordRepository, type SentenceWord } from '@/features/words/sentence-word-repository'
import { banglaTranslationOf } from '@/lib/content/reviewed-bangla'
import { findPublished } from '@/lib/payload'
import type { ReviewExample, ReviewWordContent } from './review-view-model'
import type { WordId } from './types'

/** What the review screen reads of the cards' words. */
export interface ReviewContentPort {
  findWords(wordIds: readonly WordId[], options?: ExampleHideOption): Promise<ReviewWordContent[]>
}

type WordDocument = Pick<
  Word,
  | 'english'
  | 'gender'
  | 'headword'
  | 'id'
  | 'lemma'
  | 'meanings'
  | 'noun'
  | 'pluralForm'
  | 'slug'
  | 'verb'
  | 'wordType'
>

type ExampleHideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

type ExampleDocument = Pick<
  Example,
  'bangla' | 'english' | 'germanSentence' | 'id' | 'kind' | 'meaningId' | 'order' | 'review' | 'scores' | 'tokenLinks' | 'word'
>

const text = (value: null | string | undefined) => (value && value.trim() !== '' ? value.trim() : null)
const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

function toExample(example: ExampleDocument, wordsByID: ReadonlyMap<number, SentenceWord>): ReviewExample {
  return {
    ...banglaTranslationOf(example),
    englishTranslation: text(example.english?.translation),
    germanSentence: example.germanSentence,
    id: example.id,
    kind: example.kind,
    meaningId: text(example.meaningId),
    order: example.order ?? null,
    otherWordsMaxBatch: example.scores?.otherWordsMaxBatch ?? null,
    segments: sentenceSegments(
      example.germanSentence,
      example.tokenLinks,
      wordsByID,
      example.word === null || example.word === undefined ? null : idOf(example.word),
    ),
  }
}

function toContent(word: WordDocument, examples: ReviewExample[]): ReviewWordContent {
  const verb = word.wordType === 'verb' && word.verb ? word.verb : null
  return {
    englishMeanings: (word.english?.meanings ?? [])
      .map((meaning) => text(meaning.meaning))
      .filter((meaning): meaning is string => meaning !== null),
    examples,
    gender: word.gender ?? null,
    headword: word.headword,
    id: word.id,
    lemma: word.lemma ?? word.headword,
    meanings: (word.meanings ?? []).map((meaning) => ({
      englishGloss: text(meaning.englishGloss),
      englishTerms: (meaning.englishTerms ?? [])
        .map((row) => text(row.term))
        .filter((term): term is string => term !== null),
      meaningId: text(meaning.meaningId),
    })),
    plural: text(word.pluralForm),
    pluralOnly: word.noun?.pluralOnly === true,
    singularOnly: word.noun?.singularOnly === true,
    slug: word.slug ?? '',
    verb: verb
      ? {
          auxiliaries: [...(verb.auxiliaries ?? [])],
          partizip2: text(verb.partizip2),
          praeteritum: text(verb.praeteritum),
          present3sg: text(verb.present3sg),
        }
      : null,
    wordType: word.wordType,
  }
}

/**
 * The review screen's content: the cards' published, active words and their
 * active examples, as the public sees them, and the words those examples link
 * to, in three queries for a whole session.
 */
export class PayloadReviewContent implements ReviewContentPort {
  constructor(
    private readonly find = findPublished,
    private readonly sentenceWords: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  /**
   * Each example's words link to their word pages (#24), the card's own word
   * marked. With "hide vulgar and offensive words" on, an example that
   * contains such a word, archived or not, is left out.
   */
  async findWords(
    wordIds: readonly WordId[],
    options: ExampleHideOption = { hideVulgarAndOffensiveWords: false },
  ): Promise<ReviewWordContent[]> {
    if (wordIds.length === 0) return []
    const ids = [...wordIds]

    const [words, examples] = await Promise.all([
      this.find('words', {
        depth: 0,
        pagination: false,
        select: {
          english: { meanings: true },
          gender: true,
          headword: true,
          lemma: true,
          meanings: { englishGloss: true, englishTerms: true, meaningId: true },
          noun: { pluralOnly: true, singularOnly: true },
          pluralForm: true,
          slug: true,
          verb: { auxiliaries: true, partizip2: true, praeteritum: true, present3sg: true },
          wordType: true,
        },
        where: { and: [{ id: { in: ids } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
      this.find('examples', {
        depth: 0,
        pagination: false,
        select: {
          // The read gate sees only what is selected (#43).
          bangla: true,
          review: { banglaReviewed: true },
          english: { translation: true },
          germanSentence: true,
          kind: true,
          meaningId: true,
          order: true,
          scores: { otherWordsMaxBatch: true },
          tokenLinks: true,
          word: true,
        },
        sort: ['order', 'id'],
        where: { and: [{ word: { in: ids } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    ])

    const exampleDocs = examples.docs as ExampleDocument[]
    const linkedWords = await this.sentenceWords.findByIDs(linkedWordIDs(exampleDocs))
    const wordsByID = new Map(linkedWords.map((word) => [word.id, word] as const))
    const examplesOf = new Map<string, ReviewExample[]>()
    for (const example of exampleDocs) {
      if (example.word === null || example.word === undefined) continue
      if (hidesExample(wordsInSentence(example.tokenLinks, wordsByID), options)) continue
      const key = String(idOf(example.word as number))
      examplesOf.set(key, [...(examplesOf.get(key) ?? []), toExample(example, wordsByID)])
    }

    const byId = new Map(
      (words.docs as WordDocument[]).map((word) => [
        String(word.id),
        toContent(word, examplesOf.get(String(word.id)) ?? []),
      ]),
    )
    return ids.flatMap((id) => byId.get(String(id)) ?? [])
  }
}
