// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { ActingLearner } from './repository'
import type { PayloadReviewCards } from './review-repository'
import type { NewReviewCard } from './review-types'
import type { SchedulerState } from './scheduler'

/**
 * The review cards of #88 on a real Postgres: collocation cards (one per
 * pair, several per word, outside a word's review state) and the sentence a
 * meaning card showed. Runs where a database server is configured (CI has
 * one; locally `.env.local`); the database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-01T09:00:00.000Z')

const fresh: SchedulerState = {
  difficulty: 0,
  due: NOW,
  elapsedDays: 0,
  lapses: 0,
  lastReview: null,
  learningStep: 0,
  reps: 0,
  scheduledDays: 0,
  stability: 0,
  state: 'new',
}

describe.skipIf(!url)('review cards of #88 (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: ActingLearner
  let cards: PayloadReviewCards
  const word: Record<string, number> = {}
  let example: number
  let secondExample: number

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('cards88'))
    // Imported once the database is this test's own: the repository's module reads the Payload config.
    const { PayloadReviewCards } = await import('./review-repository')
    const user = (await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Card Learner', email: 'cards88@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    learner = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' } as ActingLearner
    cards = new PayloadReviewCards(learner, async () => payload)
    for (const [lemma, wordType] of [['Angst', 'noun'], ['haben', 'verb'], ['vor', 'preposition']] as const) {
      const doc = (await payload.create({
        collection: 'words',
        data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: lemma }] }, headword: lemma, lemma, slug: lemma.toLowerCase(), wordType } as never,
        overrideAccess: true,
      })) as unknown as { id: number }
      word[lemma] = doc.id
    }
    example = ((await payload.create({
      collection: 'examples',
      data: { _status: 'published', germanSentence: 'Ich habe Angst.', kind: 'learner-sentence', word: word.Angst } as never,
      overrideAccess: true,
    })) as unknown as { id: number }).id
    secondExample = ((await payload.create({
      collection: 'examples',
      data: { _status: 'published', germanSentence: 'Angst haben alle.', kind: 'learner-sentence', word: word.Angst } as never,
      overrideAccess: true,
    })) as unknown as { id: number }).id
  }, 120_000)

  afterAll(async () => {
    await close?.()
  })

  const card = (wordId: number, overrides: Partial<NewReviewCard> = {}): NewReviewCard => ({
    cardType: 'meaning',
    createdAt: NOW,
    scheduling: fresh,
    wordId,
    ...overrides,
  })
  const collocation = (wordId: number, partnerId: number) =>
    card(wordId, { cardType: 'collocation', gapped: 'partner', partnerId })

  test('one collocation card per pair, several per word; a word card stays one per word and type', async () => {
    expect(
      await cards.addMany(learner.id, [
        card(word.Angst),
        collocation(word.Angst, word.haben),
        collocation(word.Angst, word.vor),
      ]),
    ).toBe(3)
    expect(
      await cards.addMany(learner.id, [card(word.Angst), collocation(word.Angst, word.haben), card(word.haben)]),
    ).toBe(1)

    const pairs = await cards.findCollocationCards(learner.id)
    expect(pairs.map((entry) => [entry.wordId, entry.partnerId, entry.gapped]).sort()).toEqual(
      [
        [word.Angst, word.haben, 'partner'],
        [word.Angst, word.vor, 'partner'],
      ].sort(),
    )
    // Collocation cards are about a pair: no word's review state, no word's card types.
    expect((await cards.findByLearner(learner.id)).map((state) => state.wordId).sort()).toEqual([word.Angst, word.haben].sort())
    expect(await cards.findCardTypes(learner.id, [word.Angst])).toEqual([{ cardType: 'meaning', wordId: word.Angst }])
    expect((await cards.findDue(learner.id, NOW)).filter((entry) => entry.cardType === 'collocation')).toHaveLength(2)
  })

  test("an answer that names the sentence shown stores it with the rating; one that doesn't writes neither", async () => {
    const [meaning] = (await cards.findDue(learner.id, NOW)).filter(
      (entry) => entry.cardType === 'meaning' && entry.wordId === word.Angst,
    )
    const [other] = (await cards.findDue(learner.id, NOW)).filter(
      (entry) => entry.cardType === 'meaning' && entry.wordId === word.haben,
    )
    const after = { ...fresh, due: new Date(NOW.getTime() + 600_000), lastReview: NOW, reps: 1, state: 'learning' as const }

    expect(
      await cards.recordAnswer(learner.id, { after, before: fresh, cardId: meaning.id, example, rating: 'good', reviewedAt: NOW, wordId: word.Angst }),
    ).toBe('recorded')
    expect(
      await cards.recordAnswer(learner.id, { after, before: fresh, cardId: other.id, rating: 'good', reviewedAt: NOW, wordId: word.haben }),
    ).toBe('recorded')

    expect(await cards.findCard(learner.id, meaning.id)).toMatchObject({ lastExample: example, lastRating: 'good' })
    expect(await cards.findCard(learner.id, other.id)).toMatchObject({ lastExample: null, lastRating: null })

    // Back the same day, the card shows another sentence: the log keeps both, the card only the last.
    const later = new Date(NOW.getTime() + 600_000)
    expect(
      await cards.recordAnswer(learner.id, {
        after: { ...after, due: new Date(NOW.getTime() + 86_400_000), lastReview: later, reps: 2, state: 'review' },
        before: after,
        cardId: meaning.id,
        example: secondExample,
        rating: 'easy',
        reviewedAt: later,
        wordId: word.Angst,
      }),
    ).toBe('recorded')
    expect(await cards.findCard(learner.id, meaning.id)).toMatchObject({ lastExample: secondExample, lastRating: 'easy' })
    expect(await cards.findSentencesShownSince(learner.id, NOW)).toEqual([
      { cardId: meaning.id, example },
      { cardId: meaning.id, example: secondExample },
    ])
    expect(await cards.findSentencesShownSince(learner.id, new Date(NOW.getTime() + 1))).toEqual([
      { cardId: meaning.id, example: secondExample },
    ])
  })

  test('the indexes are in the database', async () => {
    const result = await (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: { indexname: string }[] }> } }).drizzle.execute(
      sql`SELECT indexname FROM pg_indexes WHERE indexname IN ('review_cards_word_card_unique', 'review_cards_pair_unique', 'examples_token_links_gin') ORDER BY indexname`,
    )
    expect(result.rows.map((row) => row.indexname)).toEqual([
      'examples_token_links_gin',
      'review_cards_pair_unique',
      'review_cards_word_card_unique',
    ])
  })

  test("deleting the learner deletes their collocation cards with their other cards (runs last: it removes the learner)", async () => {
    expect(await cards.findCollocationCards(learner.id)).not.toHaveLength(0)

    await payload.delete({ collection: 'users', id: learner.id, overrideAccess: true })

    const { totalDocs } = await payload.count({
      collection: 'review-cards',
      overrideAccess: true,
      where: { learner: { equals: learner.id } },
    })
    expect(totalDocs).toBe(0)
  })
})

