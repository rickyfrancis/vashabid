import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Vocabulary } from '../../../collections/Vocabulary'
import { addedHowValues } from '../../features/learning/types'
import type { AccountStatus, UserRole } from './access'

function user(role: UserRole, id = 7, accountStatus: AccountStatus = 'active') {
  return { accountStatus, collection: 'users', id, role }
}

const accessArgs = (requester: unknown): AccessArgs => ({
  req: { user: requester } as PayloadRequest,
})
const fieldAccessArgs = (requester: unknown) =>
  ({ req: { user: requester } as PayloadRequest }) as FieldAccessArgs

function namedField(name: string): Field {
  const field = Vocabulary.fields.find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

describe('vocabulary collection', () => {
  test('is current learner state: no drafts, no versions', () => {
    expect(Vocabulary.slug).toBe('vocabulary')
    expect(Vocabulary.versions).toBeUndefined()
  })

  test('holds one entry per learner and word', () => {
    const learner = namedField('learner')
    const word = namedField('word')
    if (learner.type !== 'relationship' || word.type !== 'relationship') {
      throw new Error('learner and word must relate')
    }

    expect(learner).toMatchObject({ hasMany: false, index: true, relationTo: 'users', required: true })
    expect(word).toMatchObject({ hasMany: false, index: true, relationTo: 'words', required: true })
    expect(Vocabulary.indexes).toEqual([{ fields: ['learner', 'word'], unique: true }])
  })

  test('stores how the word was added, the known and retired flags and when it was added', () => {
    const addedHow = namedField('addedHow')
    if (addedHow.type !== 'select') throw new Error('addedHow must be a select')

    expect(addedHow.options.map((option) => (typeof option === 'string' ? option : option.value))).toEqual(
      [...addedHowValues],
    )
    expect(addedHow.required).toBe(true)
    expect(namedField('known')).toMatchObject({ defaultValue: false, type: 'checkbox' })
    expect(namedField('retired')).toMatchObject({ defaultValue: false, type: 'checkbox' })
    expect(namedField('addedAt')).toMatchObject({ required: true, type: 'date' })
  })

  test('lets nobody but an admin repoint an entry at another learner or word', () => {
    for (const name of ['learner', 'word']) {
      const update = (namedField(name) as { access?: { update?: (args: FieldAccessArgs) => boolean } })
        .access?.update
      if (!update) throw new Error(`${name} needs update access`)

      expect(update(fieldAccessArgs(user('admin')))).toBe(true)
      expect(update(fieldAccessArgs(user('learner')))).toBe(false)
    }
  })

  test('keeps the retired flag for the Wörter import (#41): learners cannot set it', () => {
    const access = (namedField('retired') as {
      access?: Record<'create' | 'update', (args: FieldAccessArgs) => boolean>
    }).access

    expect(access?.create(fieldAccessArgs(user('learner')))).toBe(false)
    expect(access?.update(fieldAccessArgs(user('learner')))).toBe(false)
    expect(access?.update(fieldAccessArgs(user('admin')))).toBe(true)
  })

  test('a learner reads and updates only their own vocabulary; anonymous requests get nothing', async () => {
    const access = Vocabulary.access ?? {}

    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.update?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.read?.(accessArgs(user('editor', 8)))).toEqual({ learner: { equals: 8 } })
    expect(await access.read?.(accessArgs(user('admin')))).toBe(true)
    expect(await access.create?.(accessArgs(user('learner')))).toBe(true)
    expect(await access.delete?.(accessArgs(user('admin')))).toBe(true)

    for (const operation of ['create', 'read', 'update', 'delete'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('learner', 7, 'suspended')))).toBe(false)
    }
  })

  test('a learner deletes only their own retired words (#41); everything else leaves only through an admin', async () => {
    const access = Vocabulary.access ?? {}

    expect(await access.delete?.(accessArgs(user('learner', 7)))).toEqual({
      and: [{ learner: { equals: 7 } }, { retired: { equals: true } }],
    })
    expect(await access.delete?.(accessArgs(user('editor', 8)))).toEqual({
      and: [{ learner: { equals: 8 } }, { retired: { equals: true } }],
    })
  })

  test('stamps the owner and the time it was added before validation', () => {
    expect((Vocabulary.hooks?.beforeValidate ?? []).map((hook) => hook.name)).toEqual([
      'forceVocabularyOwner',
      'stampAddedAt',
    ])
  })
})
