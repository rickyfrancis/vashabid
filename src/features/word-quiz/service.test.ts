import { describe, expect, test, vi } from 'vitest'

import { WordQuizService } from './service'

const word = {
  article: 'das' as const,
  examples: [],
  fixedPrepositions: [],
  frequency: { batch: 1, rank: 100 },
  headword: 'Haus',
  lemma: 'Haus',
  meanings: [],
  noun: { allArticles: ['das' as const], cases: [], pluralIssue: null, pluralOnly: false, singularOnly: false },
  preposition: null,
  pronunciation: { commonsFileUrl: null, recordingUrl: null },
  slug: 'das-haus',
  topSynonyms: { synonyms: [] },
  support: { english: { meanings: ['house'] } },
  verb: null,
  wordSynonyms: { synonyms: [] },
  wordType: 'noun' as const,
}

const found = ['tree', 'table', 'dog'].map((meaning, index) => ({
  english: [meaning],
  lemma: meaning,
  meanings: [],
  synonyms: [],
  rank: index,
  slug: meaning,
  usageLabels: [],
}))

const options = { hideVulgarAndOffensiveWords: false }

describe('the word quiz of a word page', () => {
  test("makes the meaning question from the words near the word's rank", async () => {
    const findNear = vi.fn().mockResolvedValue(found)
    const quiz = await new WordQuizService({ findNear }).forWord(word, options)

    expect(findNear).toHaveBeenCalledWith({ rank: 100, slug: 'das-haus', wordType: 'noun' })
    expect(quiz.map((question) => question.type)).toEqual(['meaning', 'article'])
  })

  test.each([
    ['without a rank', { ...word, frequency: null }],
    ['without English terms', { ...word, support: { english: { meanings: [] } } }],
  ])('looks for no wrong options for a word %s', async (_, given) => {
    const findNear = vi.fn()
    const quiz = await new WordQuizService({ findNear }).forWord(given, options)

    expect(findNear).not.toHaveBeenCalled()
    expect(quiz.map((question) => question.type)).toEqual(['article'])
  })
})
