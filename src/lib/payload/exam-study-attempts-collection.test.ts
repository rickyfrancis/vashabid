import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ExamStudyAttempts } from '../../../collections/ExamStudyAttempts'
import { accountData } from '../../features/account/account-data'

const accessArgs = (role: null | string): AccessArgs => ({ req: { user: role && { accountStatus: 'active', collection: 'users', id: 7, role } } as unknown as PayloadRequest })
const named = (name: string) => ExamStudyAttempts.fields.find((entry: Field) => 'name' in entry && entry.name === name) as Field & { access?: { read?: (args: FieldAccessArgs) => boolean } }

describe('checked letters of study letters (#264)', () => {
  test('are written by the server only; a learner reads their own', async () => {
    const access = ExamStudyAttempts.access ?? {}
    expect(await access.read?.(accessArgs('learner'))).toEqual({ learner: { equals: 7 } })
    expect(await access.read?.(accessArgs(null))).toBe(false)
    for (const role of ['admin', 'editor', 'learner', null]) {
      for (const operation of ['create', 'update', 'delete'] as const) expect(await access[operation]?.(accessArgs(role))).toBe(false)
    }
  })

  test('one name of an attempt is one attempt of a learner, and how it is run is in no answer', () => {
    expect(ExamStudyAttempts.indexes).toEqual([{ fields: ['learner', 'take'], unique: true }])
    for (const name of ['take', 'lease', 'claimedAt', 'leaseUntil']) expect(named(name).access?.read?.(accessArgs('learner') as unknown as FieldAccessArgs), name).toBe(false)
  })

  test('are in the account export and deleted with the account', () => {
    expect(accountData).toContainEqual({ collection: 'exam-study-attempts', download: 'examStudyAttempts', field: 'learner' })
  })
})
