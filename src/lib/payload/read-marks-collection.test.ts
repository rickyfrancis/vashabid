import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { ReadMarks } from '../../../collections/ReadMarks'
import { forceLearnerOwner } from '../../../collections/hooks/grammar-path'
import { removeLearnerData } from '../../../collections/hooks/users'
import { removeSentenceReadMarks } from '../../../collections/hooks/read-marks'
import { ReadingPool } from '../../../collections/ReadingPool'
import { Users } from '../../../collections/Users'
import type { AccountStatus, UserRole } from './access'

function user(role: UserRole, id = 7, accountStatus: AccountStatus = 'active') {
  return { accountStatus, collection: 'users', id, role }
}

const accessArgs = (requester: unknown): AccessArgs => ({ req: { user: requester } as PayloadRequest })
const fieldAccessArgs = (requester: unknown) => ({ req: { user: requester } as PayloadRequest }) as FieldAccessArgs

function namedField(fields: Field[], name: string): Field {
  const field = fields.find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

describe('read marks', () => {
  test('are current learner state without drafts or versions, stamped with when they were made', () => {
    expect(ReadMarks.slug).toBe('read-marks')
    expect(ReadMarks.versions).toBeUndefined()
    expect(ReadMarks.timestamps).not.toBe(false)
  })

  test('one per learner and reading sentence', () => {
    expect(namedField(ReadMarks.fields, 'learner')).toMatchObject({
      hasMany: false,
      index: true,
      relationTo: 'users',
      required: true,
      type: 'relationship',
    })
    expect(namedField(ReadMarks.fields, 'sentence')).toMatchObject({
      hasMany: false,
      index: true,
      relationTo: 'reading-pool',
      required: true,
      type: 'relationship',
    })
    expect(ReadMarks.indexes).toEqual([{ fields: ['learner', 'sentence'], unique: true }])
  })

  test('nobody but an admin repoints one at another learner or sentence', () => {
    for (const name of ['learner', 'sentence']) {
      const update = (namedField(ReadMarks.fields, name) as { access?: { update?: (args: FieldAccessArgs) => boolean } })
        .access?.update
      if (!update) throw new Error(`${name} needs update access`)
      expect(update(fieldAccessArgs(user('admin')))).toBe(true)
      expect(update(fieldAccessArgs(user('learner')))).toBe(false)
    }
  })

  test('a learner reads only their own and writes through the server, never the API; admins do everything', async () => {
    const access = ReadMarks.access ?? {}

    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    for (const operation of ['create', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(user('learner', 7)))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('admin')))).toBe(true)
    }
    expect(await access.read?.(accessArgs(user('admin')))).toBe(true)
    for (const operation of ['create', 'read', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('learner', 7, 'suspended')))).toBe(false)
    }
    expect(ReadMarks.hooks?.beforeValidate).toContain(forceLearnerOwner)
  })

  test('go with the learner when the account is deleted', async () => {
    expect(Users.hooks?.beforeDelete).toContain(removeLearnerData)
    const remove = vi.fn(async () => ({ docs: [], errors: [] }))
    const req = { payload: { delete: remove } } as unknown as PayloadRequest

    await removeLearnerData({ collection: Users as never, context: {}, id: 17, req })

    expect(remove).toHaveBeenCalledWith({
      collection: 'read-marks',
      overrideAccess: true,
      req,
      where: { learner: { equals: 17 } },
    })
  })

  test("go with their reading sentence when an editor deletes it, in the delete's transaction", async () => {
    expect(ReadingPool.hooks?.beforeDelete).toContain(removeSentenceReadMarks)
    const remove = vi.fn(async () => ({ docs: [], errors: [] }))
    const req = { payload: { delete: remove } } as unknown as PayloadRequest

    await removeSentenceReadMarks({ collection: ReadingPool as never, context: {}, id: 21, req })

    expect(remove).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith({
      collection: 'read-marks',
      overrideAccess: true,
      req,
      where: { sentence: { equals: 21 } },
    })
  })
})
