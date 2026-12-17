import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { forceLearnerOwner } from '../../../collections/hooks/grammar-path'
import { ShadowedSentences } from '../../../collections/ShadowedSentences'
import type { AccountStatus, UserRole } from './access'

const user = (role: UserRole, id = 7, accountStatus: AccountStatus = 'active') => ({ accountStatus, collection: 'users', id, role })
const accessArgs = (requester: unknown): AccessArgs => ({ req: { user: requester } as PayloadRequest })

function namedField(name: string) {
  const field = ShadowedSentences.fields.find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field as Extract<Field, { name: string }> & { access?: { update?: (args: FieldAccessArgs) => boolean } }
}

describe('shadowed sentences', () => {
  test('are one per learner, German text and day', () => {
    expect(namedField('learner')).toMatchObject({ hasMany: false, relationTo: 'users', required: true })
    expect(namedField('sentence')).toMatchObject({ required: true })
    expect(namedField('day')).toMatchObject({ required: true, type: 'date' })
    expect(ShadowedSentences.indexes).toEqual([{ fields: ['learner', 'sentence', 'day'], unique: true }])
    expect(ShadowedSentences.versions).toBeUndefined()
  })

  test("carry the learner's own rating, if they gave one", () => {
    const rating = namedField('rating') as unknown as { options: { value: string }[]; required?: boolean; type: string }
    expect(rating.type).toBe('select')
    expect(rating.required).not.toBe(true)
    expect(rating.options.map(({ value }) => value)).toEqual(['easy', 'ok', 'hard'])
  })

  test('are read by their learner only, and written by the server, never through the API; admins do everything', async () => {
    const access = ShadowedSentences.access ?? {}
    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.read?.(accessArgs(user('admin')))).toBe(true)
    for (const operation of ['create', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(user('learner', 7)))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('admin')))).toBe(true)
    }
    for (const operation of ['create', 'read', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('learner', 7, 'suspended')))).toBe(false)
    }
    expect(ShadowedSentences.hooks?.beforeValidate).toContain(forceLearnerOwner)
  })
})
