// @vitest-environment node
import { expect, test, vi } from 'vitest'

const { preview, reviewForSession } = vi.hoisted(() => ({ preview: vi.fn(), reviewForSession: vi.fn() }))
vi.mock('@/features/learning/review.server', () => ({ reviewForSession }))

import { cardsUntilTheEndOf } from './today.server'

const learner = { id: 7, kind: 'learner' }

test('the plan counts all the review page counts, until the day ends in Germany (#136)', async () => {
  reviewForSession.mockResolvedValue({ learner, service: { preview } })
  preview.mockResolvedValue({ dueCards: 8, newCollocationCards: 4, newFormCards: 2, newWords: 1 })
  expect(await cardsUntilTheEndOf('2026-07-10')).toBe(15)
  expect(preview).toHaveBeenCalledExactlyOnceWith(learner, new Date('2026-07-10T21:59:59.999Z'))

  // Cards that are switched off are not counted there either.
  preview.mockResolvedValue({ dueCards: 8, newWords: 1 })
  expect(await cardsUntilTheEndOf('2026-07-10')).toBe(9)
})
