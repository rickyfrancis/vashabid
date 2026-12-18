import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultExamCardOptions, defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryContentIndex, InMemoryExamPhrases, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { LearnerContext } from './types'

// What the review screen gets of phrase and mistake cards (#147): what each shows, and nothing of a word.

const NOW = new Date('2026-12-01T09:00:00.000Z')

const learner: Extract<LearnerContext, { kind: 'learner' }> = {
  dailyNewWordLimit: 10,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, exam: defaultExamCardOptions },
}

const phrase = { english: 'How about we …?', example: 'Wie wäre es, wenn wir morgen gehen?', german: 'Wie wäre es, wenn wir …?', id: 104, purpose: 'suggest' as const, register: 'both' as const }

async function setup({ topics = [{ id: 30, name: 'Nebensätze', slug: 'subordinate-clauses' }] } = {}) {
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([]),
    examPhrases: new InMemoryExamPhrases([{ id: phrase.id, purpose: phrase.purpose }, { id: 105, purpose: 'suggest' }]),
    facts: new InMemoryCardFacts([]),
    scheduler,
    vocabulary: new InMemoryVocabularyRepository(),
  })
  await cards.addMany(learner.id, [
    {
      cardType: 'mistake',
      createdAt: NOW,
      mistake: { better: 'weil ich krank bin', passage: 'weil ich bin krank', source: 'letter:3:0', topic: 30, why: { english: 'The verb goes last.', german: 'Das Verb steht am Ende.' } },
      scheduling: scheduler.initialState(NOW),
      wordId: 0,
    },
  ])
  const examCards = {
    // Phrase 105 is no longer published.
    async findPhrases(ids: readonly number[]) {
      return [phrase].filter(({ id }) => ids.includes(id))
    },
    async findTopics(ids: readonly number[]) {
      return topics.filter(({ id }) => ids.includes(id))
    },
  }
  const service = new ReviewService(engine, { findWords: async () => [] }, () => NOW, { examCards })
  return { service }
}

describe('phrase and mistake cards on the review screen (#147)', () => {
  test('a phrase card shows its purpose, register and English, then the German and its example; a mistake card its passage, then the better version, why and its topic', async () => {
    const { service } = await setup()
    const { cards } = await service.start(learner)

    expect(cards).toEqual([
      {
        better: 'weil ich krank bin',
        cardType: 'mistake',
        id: 1,
        passage: 'weil ich bin krank',
        reps: 0,
        topic: { name: 'Nebensätze', slug: 'subordinate-clauses' },
        why: { english: 'The verb goes last.', german: 'Das Verb steht am Ende.' },
        wordId: 1,
      },
      { cardType: 'phrase', english: phrase.english, example: phrase.example, german: phrase.german, id: 2, purpose: 'suggest', register: 'both', reps: 0, wordId: 104 },
    ])
  })

  test("a mistake card whose topic is not published shows without one", async () => {
    const { service } = await setup({ topics: [] })
    const { cards } = await service.start(learner)
    expect(cards.find((card) => card.cardType === 'mistake')).toMatchObject({ topic: null })
  })
})
