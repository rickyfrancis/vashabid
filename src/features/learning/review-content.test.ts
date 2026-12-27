import { describe, expect, test, vi } from 'vitest'

import { PayloadReviewContent } from './review-content'

describe('PayloadReviewContent', () => {
  test("reads the cards' published, active words and their examples, two queries for any number of words", async () => {
    const find = vi.fn(async (collection: string) =>
      collection === 'words'
        ? {
            docs: [
              {
                english: { meanings: [{ meaning: 'man' }] },
                gender: 'der',
                headword: 'der Mann',
                id: 81,
                lemma: 'Mann',
                meanings: [
                  { englishGloss: 'man, male human being', englishTerms: [{ term: 'man' }, { term: null }], meaningId: 'm1' },
                ],
                noun: { pluralOnly: null, singularOnly: true },
                pluralForm: 'Männer',
                slug: 'der-mann',
                wordType: 'noun',
              },
              {
                headword: 'gehen',
                id: 34,
                lemma: 'gehen',
                slug: 'gehen',
                verb: { auxiliaries: ['sein'], partizip2: 'gegangen', praeteritum: 'ging', present3sg: 'geht' },
                wordType: 'verb',
              },
            ],
          }
        : {
            docs: [
              {
                english: { translation: 'He is a man.' },
                germanSentence: 'Er ist ein Mann.',
                kind: 'learner-sentence',
                meaningId: 'm1',
                order: 2,
                scores: { otherWordsMaxBatch: 1 },
                word: 81,
              },
            ],
          },
    )

    const words = await new PayloadReviewContent(find as never, { findByIDs: async () => [] }).findWords([81, 34])

    expect(words).toEqual([
      {
        englishMeanings: ['man'],
        examples: [
          {
            englishTranslation: 'He is a man.',
            germanSentence: 'Er ist ein Mann.',
            kind: 'learner-sentence',
            meaningId: 'm1',
            order: 2,
            otherWordsMaxBatch: 1,
            // Imported before token links: the plain sentence.
            segments: [{ text: 'Er ist ein Mann.' }],
          },
        ],
        gender: 'der',
        headword: 'der Mann',
        id: 81,
        lemma: 'Mann',
        meanings: [{ englishGloss: 'man, male human being', englishTerms: ['man'], meaningId: 'm1' }],
        plural: 'Männer',
        pluralOnly: false,
        singularOnly: true,
        slug: 'der-mann',
        verb: null,
        wordType: 'noun',
      },
      {
        englishMeanings: [],
        examples: [],
        gender: null,
        headword: 'gehen',
        id: 34,
        lemma: 'gehen',
        meanings: [],
        plural: null,
        pluralOnly: false,
        singularOnly: false,
        slug: 'gehen',
        verb: { auxiliaries: ['sein'], partizip2: 'gegangen', praeteritum: 'ging', present3sg: 'geht' },
        wordType: 'verb',
      },
    ])
    expect(find).toHaveBeenCalledTimes(2)
    expect(find).toHaveBeenCalledWith(
      'words',
      expect.objectContaining({
        where: { and: [{ id: { in: [81, 34] } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    )
    expect(find).toHaveBeenCalledWith(
      'examples',
      expect.objectContaining({
        pagination: false,
        where: { and: [{ word: { in: [81, 34] } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    )
  })

  test('carries an example’s Bangla only once it is reviewed (#43)', async () => {
    const example = { bangla: { translation: 'সে একজন মানুষ।' }, germanSentence: 'Er ist ein Mann.', kind: 'learner-sentence', word: 81 }
    const find = vi.fn(async (collection: string) =>
      collection === 'words'
        ? { docs: [{ headword: 'der Mann', id: 81, lemma: 'Mann', slug: 'der-mann', wordType: 'noun' }] }
        : {
            docs: [
              { ...example, id: 1, review: { banglaReviewed: true } },
              { ...example, id: 2, review: { banglaReviewed: false } },
            ],
          },
    )

    const [word] = await new PayloadReviewContent(find as never, { findByIDs: async () => [] }).findWords([81])

    expect(word.examples.map((entry) => entry.banglaTranslation)).toEqual(['সে একজন মানুষ।', undefined])
    expect(find).toHaveBeenCalledWith(
      'examples',
      expect.objectContaining({ select: expect.objectContaining({ bangla: true, review: { banglaReviewed: true } }) }),
    )
  })

  test('reads nothing for no words', async () => {
    const find = vi.fn()
    expect(await new PayloadReviewContent(find as never, { findByIDs: async () => [] }).findWords([])).toEqual([])
    expect(find).not.toHaveBeenCalled()
  })
})
