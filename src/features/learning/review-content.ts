import type { Example, Word } from '@payload-types'

import { findPublished } from '@/lib/payload'
import type { CandidateExample } from './meaning-card-example'
import type { ReviewWordContent } from './review-view-model'
import type { WordId } from './types'

/** What the review screen reads of the cards' words. */
export interface ReviewContentPort {
  findWords(wordIds: readonly WordId[]): Promise<ReviewWordContent[]>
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

type ExampleDocument = Pick<
  Example,
  'english' | 'germanSentence' | 'kind' | 'meaningId' | 'order' | 'scores' | 'word'
>

const text = (value: null | string | undefined) => (value && value.trim() !== '' ? value.trim() : null)
const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

function toExample(example: ExampleDocument): CandidateExample {
  return {
    englishTranslation: text(example.english?.translation),
    germanSentence: example.germanSentence,
    kind: example.kind,
    meaningId: text(example.meaningId),
    order: example.order ?? null,
    otherWordsMaxBatch: example.scores?.otherWordsMaxBatch ?? null,
  }
}

function toContent(word: WordDocument, examples: CandidateExample[]): ReviewWordContent {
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
 * active examples, as the public sees them, in two queries for a whole
 * session.
 */
export class PayloadReviewContent implements ReviewContentPort {
  constructor(private readonly find = findPublished) {}

  async findWords(wordIds: readonly WordId[]): Promise<ReviewWordContent[]> {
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
          english: { translation: true },
          germanSentence: true,
          kind: true,
          meaningId: true,
          order: true,
          scores: { otherWordsMaxBatch: true },
          word: true,
        },
        sort: ['order', 'id'],
        where: { and: [{ word: { in: ids } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    ])

    const examplesOf = new Map<string, CandidateExample[]>()
    for (const example of examples.docs as ExampleDocument[]) {
      if (example.word === null || example.word === undefined) continue
      const key = String(idOf(example.word as number))
      examplesOf.set(key, [...(examplesOf.get(key) ?? []), toExample(example)])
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
