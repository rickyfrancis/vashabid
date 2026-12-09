import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ExerciseResults } from '../../../collections/ExerciseResults'
import { GrammarDoneMarks } from '../../../collections/GrammarDoneMarks'
import { forceLearnerOwner } from '../../../collections/hooks/grammar-path'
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

const owned = [
  ['exercise-results', ExerciseResults, 'exercise', 'grammar-exercises'],
  ['grammar-done-marks', GrammarDoneMarks, 'topic', 'grammar-topics'],
] as const

describe.each(owned)('%s collection', (slug, collection, subject, relationTo) => {
  test('is current learner state: no drafts, no versions', () => {
    expect(collection.slug).toBe(slug)
    expect(collection.versions).toBeUndefined()
  })

  test(`holds one document per learner and ${subject}`, () => {
    expect(namedField(collection.fields, 'learner')).toMatchObject({
      hasMany: false,
      index: true,
      relationTo: 'users',
      required: true,
      type: 'relationship',
    })
    expect(namedField(collection.fields, subject)).toMatchObject({
      hasMany: false,
      index: true,
      relationTo,
      required: true,
      type: 'relationship',
    })
    expect(collection.indexes).toEqual([{ fields: ['learner', subject], unique: true }])
  })

  test(`lets nobody but an admin repoint it at another learner or ${subject}`, () => {
    for (const name of ['learner', subject]) {
      const update = (namedField(collection.fields, name) as { access?: { update?: (args: FieldAccessArgs) => boolean } })
        .access?.update
      if (!update) throw new Error(`${name} needs update access`)

      expect(update(fieldAccessArgs(user('admin')))).toBe(true)
      expect(update(fieldAccessArgs(user('learner')))).toBe(false)
    }
  })

  test('a learner reads and updates only their own; admins read everyone’s; anonymous requests get nothing', async () => {
    const access = collection.access ?? {}

    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.update?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.read?.(accessArgs(user('admin')))).toBe(true)
    expect(await access.create?.(accessArgs(user('learner')))).toBe(true)
    expect(await access.delete?.(accessArgs(user('learner')))).toBe(false)
    expect(await access.delete?.(accessArgs(user('admin')))).toBe(true)

    for (const operation of ['create', 'read', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('learner', 7, 'suspended')))).toBe(false)
    }
  })

  test('stamps the owner from the request before validation', () => {
    expect(collection.hooks?.beforeValidate).toContain(forceLearnerOwner)
  })
})

describe('the owner stamp', () => {
  const stamp = (requester: unknown, data: Record<string, unknown>, operation: 'create' | 'update' = 'create') =>
    forceLearnerOwner({ data, operation, req: { user: requester } } as never)

  test('a learner cannot file a result or mark for someone else', () => {
    expect(stamp(user('learner', 7), { learner: 99 })).toMatchObject({ learner: 7 })
    expect(stamp(user('learner', 7), {})).toMatchObject({ learner: 7 })
  })

  test('an admin may file one for someone else; updates are left alone', () => {
    expect(stamp(user('admin', 1), { learner: 99 })).toMatchObject({ learner: 99 })
    expect(stamp(user('learner', 7), { learner: 99 }, 'update')).toEqual({ learner: 99 })
  })
})

describe('exercise results', () => {
  test('hold the latest result and every attempt', () => {
    const grading = namedField(ExerciseResults.fields, 'grading')
    if (grading.type !== 'select') throw new Error('grading must be a select')
    expect(grading.options.map((option) => (typeof option === 'string' ? option : option.value))).toEqual([
      'exact',
      'model-answer',
    ])
    expect(namedField(ExerciseResults.fields, 'correct')).toMatchObject({ type: 'checkbox' })
    expect(namedField(ExerciseResults.fields, 'itemsRight')).toMatchObject({ type: 'number' })
    expect(namedField(ExerciseResults.fields, 'itemsTotal')).toMatchObject({ type: 'number' })
    expect(namedField(ExerciseResults.fields, 'answeredAt')).toMatchObject({ required: true, type: 'date' })

    const attempts = namedField(ExerciseResults.fields, 'attempts')
    if (attempts.type !== 'array') throw new Error('attempts must be an array')
    expect(attempts.fields.map((field) => ('name' in field ? field.name : null))).toEqual([
      'answeredAt',
      'correct',
      'itemsRight',
      'itemsTotal',
    ])
  })
})

describe('done marks', () => {
  test('hold the learner’s mark done / not done', () => {
    expect(namedField(GrammarDoneMarks.fields, 'done')).toMatchObject({ defaultValue: true, type: 'checkbox' })
  })
})
