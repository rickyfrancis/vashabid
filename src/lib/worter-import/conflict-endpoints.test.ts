// @vitest-environment node
import type { PayloadRequest } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { conflictActionEndpoints } from './conflict-endpoints'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const mann: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['man', 'husband'],
  gender: 'der',
  headword: 'der Mann',
  importKey: 'Mann|noun',
  lemma: 'Mann',
  measures: noWordMeasures,
  rank: 81,
  slug: 'der-mann',
  usageLabels: [],
  wordType: 'noun',
}
const editor = { accountStatus: 'active', collection: 'users', id: 7, role: 'editor' }

/** An open conflict on Mann, in a fake Payload whose database adapter has transactions. */
async function conflictedMann() {
  const fake = createFakePayload({}, { versioned: ['words'] })
  await loadBundle(fake.payload, preparedBundle({ words: [mann] }))
  const id = fake.docs('words')[0].id
  await fake.payload.update({ collection: 'words', data: { lemma: 'Mann!' }, id })
  await loadBundle(fake.payload, preparedBundle({ words: [{ ...mann, rank: 82 }] }))
  const db = fake.payload.db as unknown as Record<string, unknown>
  const transactions = {
    beginTransaction: vi.fn(async () => 'transaction-1'),
    commitTransaction: vi.fn(async () => undefined),
    rollbackTransaction: vi.fn(async () => undefined),
  }
  Object.assign(db, transactions)
  return { conflict: fake.docs('import-conflicts')[0], fake, transactions }
}

function endpoint(action: 'keep' | 'take') {
  const found = conflictActionEndpoints.find((entry) => entry.path === `/:id/${action}`)
  if (!found || found.method !== 'post') throw new Error(`No POST endpoint for ${action}`)
  return found
}

type Conflict = Awaited<ReturnType<typeof conflictedMann>>['conflict']

/** The request the buttons send: the conflict's id and the fingerprint of the incoming values shown. */
function request(
  fake: Awaited<ReturnType<typeof conflictedMann>>['fake'],
  conflict: Conflict,
  user: unknown,
  body: unknown = { incomingFingerprint: conflict.incomingFingerprint },
) {
  return {
    json: async () => body,
    payload: fake.payload,
    routeParams: { id: String(conflict.id) },
    user,
  } as unknown as PayloadRequest
}

describe('conflict action endpoints: POST /api/import-conflicts/:id/take and /keep', () => {
  test('an editor takes Wörter’s version in one transaction', async () => {
    const { conflict, fake, transactions } = await conflictedMann()

    const req = request(fake, conflict, editor)
    const response = await endpoint('take').handler(req)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'taken' })
    expect(fake.docs('import-conflicts')[0]).toMatchObject({ status: 'taken' })
    expect(transactions.beginTransaction).toHaveBeenCalledTimes(1)
    expect(transactions.commitTransaction).toHaveBeenCalledWith('transaction-1')
    // Every write runs in the request, so in its transaction.
    for (const collection of ['words', 'import-conflicts']) {
      expect(fake.spies.update).toHaveBeenCalledWith(expect.objectContaining({ collection, req }))
    }
  })

  test('a learner or a visitor is refused with 403, and nothing is written', async () => {
    const { conflict, fake } = await conflictedMann()
    fake.spies.update.mockClear()

    for (const user of [{ ...editor, role: 'learner' }, null]) {
      const response = await endpoint('keep').handler(request(fake, conflict, user))
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: expect.stringContaining('editors and admins') })
    }
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('a conflict no longer open is refused with 409 and a clear message', async () => {
    const { conflict, fake } = await conflictedMann()
    await endpoint('keep').handler(request(fake, conflict, editor))

    const response = await endpoint('take').handler(request(fake, conflict, editor))

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: expect.stringContaining('kept, no longer open') })
  })

  test('a request without the incoming fingerprint is refused (400) and nothing changes', async () => {
    const { conflict, fake, transactions } = await conflictedMann()

    const response = await endpoint('keep').handler(request(fake, conflict, editor, {}))

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: expect.stringContaining('reload the page') })
    expect(transactions.rollbackTransaction).toHaveBeenCalled()
    expect(fake.docs('import-conflicts')[0]).toMatchObject({ status: 'open' })
  })

  test('a write that fails rolls the whole action back', async () => {
    const { conflict, fake, transactions } = await conflictedMann()
    fake.spies.update.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'import-conflicts') throw new Error('database gone')
      return { id: 0 }
    })

    const response = await endpoint('take').handler(request(fake, conflict, editor))

    expect(response.status).toBe(500)
    expect(transactions.rollbackTransaction).toHaveBeenCalledWith('transaction-1')
    expect(transactions.commitTransaction).not.toHaveBeenCalled()
  })
})
