import { describe, expect, test } from 'vitest'

import { meaningCardExample, type CandidateExample } from './meaning-card-example'

const example = (germanSentence: string, overrides: Partial<CandidateExample> = {}): CandidateExample => ({
  englishTranslation: `${germanSentence} (en)`,
  germanSentence,
  kind: 'learner-sentence',
  meaningId: null,
  order: 0,
  otherWordsMaxBatch: 1,
  ...overrides,
})

// der Mann in the seed fixture: one example of its first meaning, more without a meaning.
const mann = [
  example('Ich habe einen Mann.', { meaningId: 'married', order: 0, otherWordsMaxBatch: 1 }),
  example('Das ist ein Mann.', { order: 1, otherWordsMaxBatch: 1 }),
  example('Keiner hatte Achtung vor Männern wie ihm.', { kind: 'dictionary-example', order: 2, otherWordsMaxBatch: 12 }),
  example('Er ist ein kluger Mann.', { kind: 'dictionary-example', meaningId: 'man', order: 3, otherWordsMaxBatch: 11 }),
  example('Er ist ein Mann aus Wien.', { kind: 'dictionary-example', meaningId: 'man', order: 4, otherWordsMaxBatch: 6 }),
  example('Ist sie ein Mann?', { kind: 'news-sentence', meaningId: 'man', order: 5, otherWordsMaxBatch: 0 }),
]

describe('the example on a meaning card', () => {
  test("is the meaning's first example whose other words are all from batches the learner knows", () => {
    expect(meaningCardExample(mann, 'man', 11)?.germanSentence).toBe('Er ist ein kluger Mann.')
    expect(meaningCardExample(mann, 'man', 6)?.germanSentence).toBe('Er ist ein Mann aus Wien.')
  })

  test("else the word's first such example, of any meaning", () => {
    expect(meaningCardExample(mann, 'man', 2)?.germanSentence).toBe('Ich habe einen Mann.')
  })

  test("else the meaning's example whose other words reach the lowest batch", () => {
    expect(meaningCardExample(mann, 'man', 0)).toEqual(
      expect.objectContaining({ englishTranslation: 'Er ist ein Mann aus Wien. (en)', germanSentence: 'Er ist ein Mann aus Wien.' }),
    )
  })

  test("else, for a meaning without examples, the word's example reaching the lowest batch", () => {
    expect(meaningCardExample(mann, 'other', 0)?.germanSentence).toBe('Ich habe einen Mann.')
  })

  test('never a news sentence or an empty one; none at all without examples', () => {
    expect(meaningCardExample([mann[5], example('  ')], 'man', 150)).toBeNull()
    expect(meaningCardExample([], null, 150)).toBeNull()
  })
})
