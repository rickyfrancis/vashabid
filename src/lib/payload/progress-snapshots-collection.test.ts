import type { AccessArgs, Field, PayloadRequest } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import config from '../../../payload.config'
import { ProgressSnapshots } from '../../../collections/ProgressSnapshots'
import { forceLearnerOwner } from '../../../collections/hooks/grammar-path'
import { removeLearnerData } from '../../../collections/hooks/users'
import { Users } from '../../../collections/Users'
import type { AccountStatus, UserRole } from './access'

function user(role: UserRole, id = 7, accountStatus: AccountStatus = 'active') {
  return { accountStatus, collection: 'users', id, role }
}

const accessArgs = (requester: unknown): AccessArgs => ({ req: { user: requester } as PayloadRequest })

function namedField(fields: Field[], name: string): Field {
  const found = fields
    .flatMap((field) => ('fields' in field && !('name' in field) ? field.fields : [field]))
    .find((field) => 'name' in field && field.name === name)
  if (!found) throw new Error(`Missing field: ${name}`)
  return found
}

describe('progress snapshots', () => {
  test('are registered', async () => {
    expect((await config).collections.map((collection) => collection.slug)).toContain('progress-snapshots')
  })

  test("one per learner and day, with the day's coverage and the vocabulary by learning stage", () => {
    expect(ProgressSnapshots.slug).toBe('progress-snapshots')
    expect(ProgressSnapshots.versions).toBeUndefined()
    expect(namedField(ProgressSnapshots.fields, 'learner')).toMatchObject({
      index: true,
      relationTo: 'users',
      required: true,
      type: 'relationship',
    })
    expect(namedField(ProgressSnapshots.fields, 'day')).toMatchObject({ required: true, type: 'date' })
    // When the snapshot's learner state was read: an older capture never replaces a newer one.
    expect(namedField(ProgressSnapshots.fields, 'capturedAt')).toMatchObject({ required: true, type: 'date' })
    for (const name of [
      'coverageSeenSpoken',
      'coverageSeenWritten',
      'coverageLearntSpoken',
      'coverageLearntWritten',
      'wordsLearning',
      'wordsLearnt',
      'wordsKnown',
    ]) {
      expect(namedField(ProgressSnapshots.fields, name)).toMatchObject({ required: true, type: 'number' })
    }
    expect(ProgressSnapshots.indexes).toEqual([{ fields: ['learner', 'day'], unique: true }])
  })

  test('a learner reads only their own and writes none through the API; admins do everything', async () => {
    const access = ProgressSnapshots.access ?? {}

    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    for (const operation of ['create', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(user('learner', 7)))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('admin')))).toBe(true)
    }
    for (const operation of ['create', 'read', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
    }
    expect(ProgressSnapshots.hooks?.beforeValidate).toContain(forceLearnerOwner)
  })

  test('go with the learner when the account is deleted', async () => {
    expect(Users.hooks?.beforeDelete).toContain(removeLearnerData)
    const remove = vi.fn(async () => ({ docs: [], errors: [] }))
    const req = { payload: { delete: remove } } as unknown as PayloadRequest

    await removeLearnerData({ collection: Users as never, context: {}, id: 17, req })

    expect(remove).toHaveBeenCalledWith({
      collection: 'progress-snapshots',
      overrideAccess: true,
      req,
      where: { learner: { equals: 17 } },
    })
  })
})
