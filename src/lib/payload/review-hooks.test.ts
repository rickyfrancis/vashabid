import type { PayloadRequest } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { forceReviewOwner, requireOwnCard } from '../../../collections/hooks/review'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }

function request(requester: unknown, cards: Record<number, { learner: number; word: number }> = {}) {
  const findByID = vi.fn(async ({ id }: { id: number }) => cards[id] ?? null)
  return { payload: { findByID }, user: requester } as unknown as PayloadRequest
}

describe('forceReviewOwner', () => {
  test('stamps the signed-in learner as the owner, whatever the request states', async () => {
    const data = await forceReviewOwner({
      data: { learner: 99, word: 4 },
      operation: 'create',
      req: request(learner),
    } as never)

    expect(data).toMatchObject({ learner: 7, word: 4 })
  })

  test('lets an admin file a card for another learner, and leaves updates alone', async () => {
    const admin = { ...learner, role: 'admin' }
    expect(
      await forceReviewOwner({ data: { learner: 99 }, operation: 'create', req: request(admin) } as never),
    ).toMatchObject({ learner: 99 })
    expect(
      await forceReviewOwner({ data: { reps: 2 }, operation: 'update', req: request(learner) } as never),
    ).toEqual({ reps: 2 })
  })
})

describe('requireOwnCard', () => {
  const cards = { 3: { learner: 7, word: 40 }, 4: { learner: 8, word: 41 } }

  test("takes a log entry for the learner's own card, with the card's word", async () => {
    const data = await requireOwnCard({
      data: { card: 3, learner: 7, word: 99 },
      operation: 'create',
      req: request(learner, cards),
    } as never)

    expect(data).toMatchObject({ card: 3, learner: 7, word: 40 })
  })

  test("refuses a log entry for another learner's card, or for no card", async () => {
    for (const card of [4, 5]) {
      await expect(
        requireOwnCard({
          data: { card, learner: 7, word: 41 },
          operation: 'create',
          req: request(learner, cards),
        } as never),
      ).rejects.toThrow()
    }
  })
})
