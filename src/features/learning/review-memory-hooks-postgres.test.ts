// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { MemoryHookService } from '@/features/memory-hooks/service'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { LearnerContext } from './types'

/**
 * What memory hooks (#86) cost a review session, on a real Postgres: the
 * hooks of all its cards are read together. Runs where a database server is
 * configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const WORDS = 40

type Learner = Extract<LearnerContext, { kind: 'learner' }>

describe.skipIf(!url)("a review session's memory hooks (real Postgres)", () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: Learner
  const words: number[] = []

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('hooks86s'))
    for (let index = 0; index < WORDS; index += 1) {
      const { id } = await payload.create({
        collection: 'words',
        data: {
          _status: 'published',
          cefrLevel: 'A1',
          english: { meanings: [{ meaning: 'beach' }] },
          gender: 'der',
          headword: `der Strand ${index}`,
          lemma: `Strand ${index}`,
          pluralForm: `Strände ${index}`,
          slug: `strand-${index}`,
          wordType: 'noun',
        } as never,
        overrideAccess: true,
      })
      words.push(Number(id))
    }
    const user = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Reviewer', email: 'reviewer@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    learner = { dailyNewWordLimit: WORDS, id: Number(user.id), kind: 'learner', options: defaultLearningSetup.options }
    for (const word of words) {
      await payload.create({
        collection: 'vocabulary',
        data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner: learner.id, word } as never,
        overrideAccess: true,
      })
    }
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  async function sessions(learner: Learner) {
    // Imported once the database is this test's own: the modules read the Payload config.
    const [{ PayloadMemoryHooks }, { createFsrsScheduler }, { PayloadContentIndex, PayloadVocabularyRepository }, { PayloadReviewContent }, { ReviewEngine }, { PayloadCardFacts, PayloadReviewCards }, { ReviewService }, { PayloadCollocationPairs }, { PayloadPresentForms }] =
      await Promise.all([
        import('@/features/memory-hooks/repository'),
        import('./fsrs-scheduler'),
        import('./repository'),
        import('./review-content'),
        import('./review-engine'),
        import('./review-repository'),
        import('./review-service'),
        import('./collocation-repository'),
        import('./form-cards-repository'),
      ])
    const user = { accountStatus: 'active', collection: 'users', id: learner.id, role: 'learner' }
    const collocations = new PayloadCollocationPairs()
    const engine = new ReviewEngine({
      cards: new PayloadReviewCards(user),
      collocations,
      content: new PayloadContentIndex(),
      facts: new PayloadCardFacts(),
      presentForms: new PayloadPresentForms(),
      scheduler: await createFsrsScheduler(),
      vocabulary: new PayloadVocabularyRepository(user),
    })
    const service = (memoryHooks?: MemoryHookService) => new ReviewService(engine, new PayloadReviewContent(), undefined, { collocations, memoryHooks })
    const query = vi.spyOn((payload.db as unknown as { pool: { query: (...args: unknown[]) => unknown } }).pool, 'query')
    return {
      async measure(withHooks: boolean) {
        const review = service(withHooks ? new MemoryHookService(new PayloadMemoryHooks(user)) : undefined)
        query.mockClear()
        const { cards } = await review.start(learner)
        return { cards, queries: query.mock.calls.length }
      },
    }
  }

  test('takes three more queries than without them, whether the words have hooks or not', async () => {
    const { measure } = await sessions(learner)
    // The first session introduces the words; the measured ones only show them.
    expect((await measure(false)).cards).toHaveLength(WORDS * 2)

    const without = await measure(false)
    const noneYet = await measure(true)
    expect(noneYet.cards.every((card) => card.genderImage && !card.memoryHook)).toBe(true)
    expect(noneYet.queries - without.queries).toBeLessThanOrEqual(3)

    for (const word of words) {
      await payload.create({ collection: 'memory-hooks', data: { _status: 'published', english: { keyword: 'strand', scene: 'A scene.' }, word }, overrideAccess: true })
      if (word % 2 === 0) {
        await payload.create({ collection: 'learner-hooks', data: { keyword: 'own', learner: learner.id, word } as never, overrideAccess: true })
      }
    }
    const withHooks = await measure(true)
    expect(withHooks.cards).toHaveLength(WORDS * 2)
    expect(withHooks.cards.every((card) => card.memoryHook)).toBe(true)
    expect(withHooks.queries).toBe(noneYet.queries)
  }, 60_000)

  test('takes no more than that with form cards on', async () => {
    const VERBS = 5
    const user = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Form Reviewer', email: 'forms@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    const typing: Learner = { ...learner, id: Number(user.id), review: { ...defaultReviewCardOptions, formCards: true } }
    for (let index = 0; index < VERBS; index += 1) {
      const { id: word } = await payload.create({
        collection: 'words',
        data: {
          _status: 'published',
          cefrLevel: 'A1',
          english: { meanings: [{ meaning: 'drive' }] },
          headword: `fahren ${index}`,
          lemma: `fahren ${index}`,
          slug: `fahren-${index}`,
          verb: {
            conjugation: [
              { form: 'fährst', person: 'second-singular', tense: 'present' },
              { form: 'fährt', person: 'third-singular', tense: 'present' },
            ],
            presentChange: 'du fährst, er fährt',
          },
          wordType: 'verb',
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'vocabulary',
        data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner: typing.id, word } as never,
        overrideAccess: true,
      })
      await payload.create({ collection: 'memory-hooks', data: { _status: 'published', english: { keyword: 'far' }, word: Number(word) }, overrideAccess: true })
    }
    const { measure } = await sessions(typing)
    // The first session introduces the verbs, the second their form cards; the measured ones only show them.
    await measure(false)
    await measure(false)

    const without = await measure(false)
    const withHooks = await measure(true)

    const formCards = withHooks.cards.filter((card) => card.cardType === 'present-forms')
    expect(formCards).toHaveLength(VERBS)
    expect(formCards.every((card) => card.memoryHook && !card.genderImage)).toBe(true)
    expect(withHooks.queries - without.queries).toBeLessThanOrEqual(3)
  }, 60_000)
})
