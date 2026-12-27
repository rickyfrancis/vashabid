// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { ActingLearner } from './repository'
import type { PayloadReviewCards } from './review-repository'
import type { NewReviewCard } from './review-types'

/**
 * One word's review state and due date (#226) on a real Postgres. Runs where a database server is configured; the
 * database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-01T09:00:00.000Z')

describe.skipIf(!url)("one word's review cards (real Postgres)", () => {
  let payload: Payload
  let close: () => Promise<void>
  let first: { cards: PayloadReviewCards; id: number }
  let second: { cards: PayloadReviewCards; id: number }
  const word: Record<string, number> = {}

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('status226'))
    // Imported once the database is this test's own: the repository's module reads the Payload config.
    const { PayloadReviewCards } = await import('./review-repository')
    const learner = async (name: string) => {
      const user = (await payload.create({
        collection: 'users',
        data: { accountStatus: 'active', displayName: name, email: `${name}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
        overrideAccess: true,
      })) as unknown as { id: number }
      const acting = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' } as ActingLearner
      return { cards: new PayloadReviewCards(acting, async () => payload), id: user.id }
    }
    first = await learner('status-first')
    second = await learner('status-second')
    for (const [lemma, wordType] of [['Angst', 'noun'], ['haben', 'verb']] as const) {
      const doc = (await payload.create({
        collection: 'words',
        data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: lemma }] }, headword: lemma, lemma, slug: lemma.toLowerCase(), wordType } as never,
        overrideAccess: true,
      })) as unknown as { id: number }
      word[lemma] = doc.id
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  })

  const card = (wordId: number, cardType: NewReviewCard['cardType'], due: string, stability: number, extra: Partial<NewReviewCard> = {}): NewReviewCard => ({
    cardType,
    createdAt: NOW,
    scheduling: { difficulty: 5, due: new Date(due), elapsedDays: 0, lapses: 0, lastReview: NOW, learningStep: 0, reps: 1, scheduledDays: 1, stability, state: 'review' },
    wordId,
    ...extra,
  })

  test("gives the earliest due date and the lowest stability over the word's own card set, for this learner only", async () => {
    await first.cards.addMany(first.id, [
      card(word.Angst, 'meaning', '2026-12-09T08:00:00.000Z', 30),
      card(word.Angst, 'gender-and-plural', '2026-12-03T08:00:00.000Z', 25),
      card(word.Angst, 'collocation', '2026-11-29T08:00:00.000Z', 1, { gapped: 'partner', partnerId: word.haben }),
      card(word.haben, 'meaning', '2026-11-30T08:00:00.000Z', 2),
    ])
    await second.cards.addMany(second.id, [card(word.Angst, 'meaning', '2026-11-28T08:00:00.000Z', 3)])

    expect(await first.cards.findByWord(first.id, word.Angst)).toEqual({
      due: new Date('2026-12-03T08:00:00.000Z'),
      introducedAt: NOW,
      reps: 1,
      stabilityDays: 25,
      wordId: word.Angst,
    })
    expect(await second.cards.findByWord(second.id, word.Angst)).toMatchObject({ due: new Date('2026-11-28T08:00:00.000Z'), stabilityDays: 3 })
    expect(await second.cards.findByWord(second.id, word.haben)).toBeNull()
  })

  test('says that no card of a new word has been answered', async () => {
    const untouched = card(word.haben, 'principal-parts', NOW.toISOString(), 0)
    await second.cards.addMany(second.id, [{ ...untouched, scheduling: { ...untouched.scheduling, lastReview: null, reps: 0, state: 'new' } }])

    expect(await second.cards.findByWord(second.id, word.haben)).toMatchObject({ due: NOW, reps: 0 })
  })

  test("refuses to read another learner's cards", async () => {
    await expect(first.cards.findByWord(second.id, word.Angst)).rejects.toThrow("another learner's review cards")
  })
})
