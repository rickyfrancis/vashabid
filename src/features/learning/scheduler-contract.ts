import { describe, expect, test } from 'vitest'

import { LEARNT_STABILITY_DAYS } from './engine'
import { reviewRatings, type ReviewRating, type SchedulerProvider, type SchedulerState } from './scheduler'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date('2026-12-01T09:00:00.000Z')

/** A card answered "good" until the scheduler puts it in review, then answered at its due time. */
function reviewCard(provider: SchedulerProvider): SchedulerState {
  let state = provider.initialState(NOW)
  let at = NOW
  for (let step = 0; step < 10 && state.state !== 'review'; step += 1) {
    state = provider.next(state, 'good', at)
    at = state.due
  }
  return state
}

/**
 * The behaviour every `SchedulerProvider` must show, whatever algorithm is
 * behind it: the learning engine relies on these guarantees without knowing
 * which provider is installed (spec #15). The FSRS provider and the engine
 * tests' fake both run it.
 *
 * Pass a factory rather than an instance so each test gets a clean provider.
 */
export function describeSchedulerProviderContract(
  name: string,
  createProvider: () => Promise<SchedulerProvider> | SchedulerProvider,
): void {
  describe(`${name} satisfies the SchedulerProvider contract`, () => {
    test('has a non-empty, stable id', async () => {
      const provider = await createProvider()

      expect(provider.id).toBeTruthy()
      expect(provider.id).toBe((await createProvider()).id)
    })

    test('starts a card as new, due now, never reviewed', async () => {
      const provider = await createProvider()

      expect(provider.initialState(NOW)).toEqual({
        difficulty: expect.any(Number),
        due: NOW,
        elapsedDays: 0,
        lapses: 0,
        lastReview: null,
        learningStep: 0,
        reps: 0,
        scheduledDays: 0,
        stability: 0,
        state: 'new',
      })
    })

    test('any answer to a new card counts one review at that time and schedules it later', async () => {
      const provider = await createProvider()

      for (const rating of reviewRatings) {
        const next = provider.next(provider.initialState(NOW), rating, NOW)

        expect(next.reps).toBe(1)
        expect(next.lapses).toBe(0)
        expect(next.lastReview).toEqual(NOW)
        expect(next.elapsedDays).toBe(0)
        expect(next.due.getTime()).toBeGreaterThan(NOW.getTime())
        expect(next.state).not.toBe('new')
        expect(next.stability).toBeGreaterThan(0)
      }
    })

    test('a better answer never brings a card back sooner', async () => {
      const provider = await createProvider()
      const review = reviewCard(provider)

      for (const [state, at] of [
        [provider.initialState(NOW), NOW],
        [review, review.due],
      ] as const) {
        const dues = reviewRatings.map((rating) => provider.next(state, rating, at).due.getTime())
        expect(dues).toEqual([...dues].sort((a, b) => a - b))
      }
    })

    test('"again" on a card in review counts a lapse and brings it back sooner than "good"', async () => {
      const provider = await createProvider()
      const review = reviewCard(provider)
      expect(review.state).toBe('review')

      const again = provider.next(review, 'again', review.due)
      const good = provider.next(review, 'good', review.due)

      expect(again.lapses).toBe(review.lapses + 1)
      expect(good.lapses).toBe(review.lapses)
      expect(again.state).toBe('relearning')
      expect(again.due.getTime()).toBeLessThan(good.due.getTime())
      expect(again.stability).toBeLessThan(good.stability)
    })

    test('counts the days since the last review', async () => {
      const provider = await createProvider()
      const first = provider.next(provider.initialState(NOW), 'easy', NOW)
      const later = new Date(NOW.getTime() + 3 * DAY)

      expect(provider.next(first, 'good', later).elapsedDays).toBe(3)
    })

    test('is pure: the same answer gives the same state, and the old state is left as it was', async () => {
      const provider = await createProvider()
      const state = provider.next(provider.initialState(NOW), 'good', NOW)
      const copy = structuredClone(state)
      const at = new Date(NOW.getTime() + 2 * DAY)

      const rating: ReviewRating = 'hard'
      expect(provider.next(state, rating, at)).toEqual(provider.next(state, rating, at))
      expect(state).toEqual(copy)
    })

    test(`answering "good" on time brings a card to ${LEARNT_STABILITY_DAYS} days' stability`, async () => {
      const provider = await createProvider()
      let state = provider.initialState(NOW)
      let at = NOW
      let reviews = 0

      while (state.stability < LEARNT_STABILITY_DAYS && reviews < 12) {
        const next = provider.next(state, 'good', at)
        if (state.state === 'review') expect(next.stability).toBeGreaterThan(state.stability)
        state = next
        at = state.due
        reviews += 1
      }

      expect(state.stability).toBeGreaterThanOrEqual(LEARNT_STABILITY_DAYS)
    })
  })
}
