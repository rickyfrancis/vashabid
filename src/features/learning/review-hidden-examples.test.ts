import { describe, expect, test, vi } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { PayloadReviewContent } from './review-content'

// "Hide vulgar and offensive words" applies to every sentence shown (#24,
// carried over from #35): a review card's example too.
const mann = { headword: 'der Mann', id: 81, lemma: 'Mann', slug: 'der-mann', wordType: 'noun' }
const examples = [
  {
    germanSentence: 'Er ist ein Mann.',
    kind: 'learner-sentence',
    order: 0,
    tokenLinks: [
      { end: 2, start: 0, word: 15 },
      { end: 6, start: 3, word: 2 },
      { end: 10, start: 7, word: 5 },
      { end: 15, start: 11, word: 81 },
    ],
    word: 81,
  },
  {
    germanSentence: 'So ein Scheißmann.',
    kind: 'learner-sentence',
    order: 1,
    tokenLinks: [
      { end: 2, start: 0, word: null },
      { end: 6, start: 3, word: 5 },
      { end: 17, start: 7, word: 7000 },
    ],
    word: 81,
  },
  {
    germanSentence: 'Der Idiot ist ein Mann.',
    kind: 'learner-sentence',
    order: 2,
    tokenLinks: [
      { end: 3, start: 0, word: 1 },
      { end: 9, start: 4, word: 7001 },
    ],
    word: 81,
  },
  // Imported before token links: nothing to judge it by, so it stays.
  { germanSentence: 'Ein Mann.', kind: 'learner-sentence', order: 3, word: 81 },
]
const linkedWords: SentenceWord[] = [
  { headword: 'der Scheißmann', id: 7000, linkable: true, meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-scheissmann' },
  { headword: 'der Idiot', id: 7001, linkable: true, slug: 'der-idiot', usageLabels: ['offensive'] },
  { headword: 'er', id: 15, linkable: true, slug: 'er', usageLabels: [] },
]

function contentFor() {
  const find = vi.fn(async (collection: string) => ({ docs: collection === 'examples' ? examples : [mann] }))
  // The words the examples link to, with their labels: read once, whatever the option.
  const sentenceWords = {
    findByIDs: vi.fn(async (ids: number[]) => linkedWords.filter((word) => ids.includes(word.id))),
  }
  return { content: new PayloadReviewContent(find as never, sentenceWords), find }
}

describe('review cards: "hide vulgar and offensive words"', () => {
  test('with the option on, an example that contains a vulgar or offensive word is not a card’s example', async () => {
    const { content } = contentFor()

    const [word] = await content.findWords([81], { hideVulgarAndOffensiveWords: true })

    expect(word.examples.map((example) => example.germanSentence)).toEqual(['Er ist ein Mann.', 'Ein Mann.'])
  })

  test('with the option off, every example is kept', async () => {
    const { content, find } = contentFor()

    const [word] = await content.findWords([81], { hideVulgarAndOffensiveWords: false })

    expect(word.examples.map((example) => example.germanSentence)).toEqual([
      'Er ist ein Mann.',
      'So ein Scheißmann.',
      'Der Idiot ist ein Mann.',
      'Ein Mann.',
    ])
    expect(find).toHaveBeenCalledTimes(2)
  })
})
