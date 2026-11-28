import type { PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { forceVocabularyOwner, stampAddedAt } from '../../../collections/hooks/vocabulary'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }
const request = (requester: unknown) => ({ user: requester }) as unknown as PayloadRequest

describe('forceVocabularyOwner', () => {
  test('stamps the signed-in learner as the owner of a new entry', async () => {
    const data = await forceVocabularyOwner({
      data: { word: 4 },
      operation: 'create',
      req: request(learner),
    } as never)

    expect(data).toMatchObject({ learner: 7, word: 4 })
  })

  test('ignores an owner the request states', async () => {
    const data = await forceVocabularyOwner({
      data: { learner: 99, word: 4 },
      operation: 'create',
      req: request(learner),
    } as never)

    expect((data as { learner: unknown }).learner).toBe(7)
  })

  test('lets an admin file an entry for another learner', async () => {
    const data = await forceVocabularyOwner({
      data: { learner: 99, word: 4 },
      operation: 'create',
      req: request({ ...learner, role: 'admin' }),
    } as never)

    expect((data as { learner: unknown }).learner).toBe(99)
  })

  test('leaves updates alone', async () => {
    const data = await forceVocabularyOwner({
      data: { known: true },
      operation: 'update',
      req: request(learner),
    } as never)

    expect(data).toEqual({ known: true })
  })
})

describe('stampAddedAt', () => {
  test('stamps a new entry with the time it was added', async () => {
    const before = Date.now()
    const data = (await stampAddedAt({ data: { word: 4 }, operation: 'create' } as never)) as {
      addedAt: string
    }

    expect(new Date(data.addedAt).getTime()).toBeGreaterThanOrEqual(before)
  })

  test('keeps a time the server states, and never moves it on update', async () => {
    expect(
      await stampAddedAt({
        data: { addedAt: '2026-11-01T00:00:00.000Z' },
        operation: 'create',
      } as never),
    ).toEqual({ addedAt: '2026-11-01T00:00:00.000Z' })
    expect(await stampAddedAt({ data: { known: true }, operation: 'update' } as never)).toEqual({
      known: true,
    })
  })
})
