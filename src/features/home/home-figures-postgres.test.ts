// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { ActingLearner } from '@/features/learning/repository'
import type { PayloadHomeFigures } from './home-figures'

/**
 * The personal Home's figures (#172) on a real Postgres: how many review cards are due
 * for a learner. Runs where a database server is configured (CI has one;
 * locally `.env.local`); the database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-01T09:00:00.000Z')
const TOMORROW = new Date('2026-12-02T09:00:00.000Z')

describe.skipIf(!url)('the figures of the personal Home (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: ActingLearner
  let figures: PayloadHomeFigures
  const word: Record<string, number> = {}

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('home172'))
    // Imported once the database is this test's own: the repository's module reads the Payload config.
    const { PayloadHomeFigures } = (await import('./home-figures')) as { PayloadHomeFigures: new (
      learner: ActingLearner,
      getPayload: () => Promise<Payload>,
    ) => PayloadHomeFigures }
    const user = (await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Figure Learner', email: 'figures172@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    learner = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' } as ActingLearner
    figures = new PayloadHomeFigures(learner, async () => payload)
    for (const [lemma, wordType] of [['Angst', 'noun'], ['haben', 'verb'], ['vor', 'preposition'], ['alt', 'adjective'], ['neu', 'adjective']] as const) {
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

  const vocabulary = (wordId: number, known = false) =>
    payload.create({
      collection: 'vocabulary',
      data: { addedAt: NOW.toISOString(), addedHow: 'added-from-page', known, learner: learner.id, word: wordId } as never,
      overrideAccess: true,
    })

  const card = async (wordId: number, cardType = 'meaning', due = NOW) =>
    (await payload.create({
      collection: 'review-cards',
      data: {
        cardType, difficulty: 0, due: due.toISOString(), elapsedDays: 0, lapses: 0, learner: learner.id, learningStep: 0,
        reps: 0, scheduledDays: 0, stability: 0, state: 'new', word: wordId,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }

  const database = () => (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<unknown> } }).drizzle

  test('counts the due cards the review would show', async () => {
    await vocabulary(word.Angst!)
    await vocabulary(word.haben!)
    await vocabulary(word.vor!, true)
    await vocabulary(word.alt!)
    await card(word.Angst!)
    await card(word.haben!, 'meaning', TOMORROW)
    await card(word.vor!) // known
    await card(word.alt!) // retired below
    await card(word.neu!) // not in the vocabulary
    await card(word.Angst!, 'principal-parts')
    await database().execute(sql`UPDATE "vocabulary" SET "retired" = true WHERE "word_id" = ${word.alt!}`)

    expect(await figures.dueCards(learner.id as number, NOW, ['meaning'])).toBe(1)
    expect(await figures.dueCards(learner.id as number, NOW, ['meaning', 'principal-parts'])).toBe(2)
    expect(await figures.dueCards(learner.id as number, NOW, [])).toBe(0)
  })

  test('counts reviews per day, only from the start of the window', async () => {
    const { id: cardId } = await card(word.Angst!, 'gender-and-plural')
    for (const [number, reviewedAt] of [[1, '2025-01-01T10:00:00.000Z'], [2, '2026-11-30T23:59:00.000Z'], [3, '2026-12-01T08:00:00.000Z']] as const) {
      await database().execute(sql`
        INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "rating", "reviewed_at", "review_number",
          "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
          "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
        VALUES (${learner.id}, ${cardId}, ${word.Angst!}, 'good', ${reviewedAt}, ${number},
          ${reviewedAt}, 'review', 1, 1, 0, 1, 1, 0, 0,
          ${reviewedAt}, 'review', 1, 1, 0, 1, 1, 0, 0)
      `)
    }

    expect(await figures.reviewDays(learner.id as number, new Date('2026-01-01T00:00:00.000Z'))).toEqual([
      { day: '2026-11-30', reviews: 1 },
      { day: '2026-12-01', reviews: 1 },
    ])
  })

  test('has an index for the review figures: by learner and time of review (#184)', async () => {
    const { rows } = (await database().execute(sql`SELECT indexdef FROM pg_indexes WHERE tablename = 'review_logs'`)) as { rows: { indexdef: string }[] }
    expect(rows.map(({ indexdef }) => indexdef)).toContainEqual(expect.stringMatching(/\(learner_id, reviewed_at\)$/))
  })

  test('asking for another learner’s figures rejects', async () => {
    const other = (await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Other Learner', email: 'other172@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    await expect(figures.dueCards(other.id, NOW, ['meaning'])).rejects.toThrow()
    await expect(figures.reviewDays(other.id, NOW)).rejects.toThrow()
  })
})
