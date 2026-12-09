import { describe, expect, test, vi } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { PayloadReviewContent } from './review-content'
import type { ReviewCard } from './review-types'
import { toReviewCardView } from './review-view-model'

// A meaning card's example links its words to their word pages (#24 on #37),
// the card's own word marked, as on the word page.
const mann = { headword: 'der Mann', id: 81, lemma: 'Mann', slug: 'der-mann', wordType: 'noun' }
const clever = {
  english: { translation: 'He is a clever man.' },
  germanSentence: 'Er ist ein kluger Mann.',
  kind: 'learner-sentence',
  order: 0,
  tokenLinks: [
    { end: 2, start: 0, word: 15 },
    { end: 6, start: 3, word: 2 },
    { end: 10, start: 7, word: 5 },
    { end: 17, start: 11, word: 40 },
    { end: 22, start: 18, word: 81 },
  ],
  word: 81,
}
const withArchivedVulgarWord = {
  germanSentence: 'So ein Mistmann.',
  kind: 'learner-sentence',
  order: 1,
  tokenLinks: [
    { end: 2, start: 0, word: null },
    { end: 6, start: 3, word: 5 },
    { end: 15, start: 7, word: 7002 },
  ],
  word: 81,
}
const linkedWords: SentenceWord[] = [
  { headword: 'er', id: 15, linkable: true, slug: 'er' },
  { headword: 'sein', id: 2, linkable: true, slug: 'sein' },
  { headword: 'ein', id: 5, linkable: true, slug: 'ein' },
  // Not published, or archived: no link, still a reason to hide.
  { headword: '', id: 40, linkable: false, slug: '' },
  { headword: 'der Mann', id: 81, linkable: true, slug: 'der-mann' },
  { headword: '', id: 7002, linkable: false, slug: '', usageLabels: ['vulgar'] },
]

const card: ReviewCard = {
  cardType: 'meaning',
  createdAt: new Date('2026-12-01T09:00:00.000Z'),
  id: 3,
  scheduling: {
    difficulty: 0,
    due: new Date('2026-12-01T09:00:00.000Z'),
    elapsedDays: 0,
    lapses: 0,
    lastReview: null,
    learningStep: 0,
    reps: 0,
    scheduledDays: 0,
    stability: 0,
    state: 'new',
  },
  wordId: 81,
}

function contentFor() {
  const find = vi.fn(async (collection: string) => ({ docs: collection === 'examples' ? [clever, withArchivedVulgarWord] : [mann] }))
  const sentenceWords = {
    findByIDs: vi.fn(async (ids: number[]) => linkedWords.filter((word) => ids.includes(word.id))),
  }
  return { content: new PayloadReviewContent(find as never, sentenceWords), sentenceWords }
}

describe('review cards: the example’s words are links', () => {
  test("each linked word of a meaning card's example opens its word page; the card's own word is marked", async () => {
    const { content, sentenceWords } = contentFor()

    const [word] = await content.findWords([81], { hideVulgarAndOffensiveWords: true })
    const view = toReviewCardView(card, word, 99)

    expect(view.cardType === 'meaning' && view.example).toEqual({
      english: 'He is a clever man.',
      german: 'Er ist ein kluger Mann.',
      segments: [
        { headword: 'er', slug: 'er', text: 'Er' },
        { text: ' ' },
        { headword: 'sein', slug: 'sein', text: 'ist' },
        { text: ' ' },
        { headword: 'ein', slug: 'ein', text: 'ein' },
        { text: ' kluger ' },
        { current: true, text: 'Mann' },
        { text: '.' },
      ],
    })
    // The words of every card's examples: one read for the session.
    expect(sentenceWords.findByIDs).toHaveBeenCalledTimes(1)
  })

  test('with the option on, an example with an archived vulgar word is still left out', async () => {
    const [word] = await contentFor().content.findWords([81], { hideVulgarAndOffensiveWords: true })

    expect(word.examples.map((example) => example.germanSentence)).toEqual(['Er ist ein kluger Mann.'])
  })
})
