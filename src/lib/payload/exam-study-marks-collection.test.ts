import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ExamStudyMarks } from '../../../collections/ExamStudyMarks'
import { forceLearnerOwner } from '../../../collections/hooks/grammar-path'
import { accountData } from '../../features/account/account-data'
import type { AccountStatus, UserRole } from './access'

const user = (role: UserRole, id = 7, accountStatus: AccountStatus = 'active') => ({ accountStatus, collection: 'users', id, role })
const accessArgs = (requester: unknown): AccessArgs => ({ req: { user: requester } as PayloadRequest })
const named = (name: string) => ExamStudyMarks.fields.find((entry: Field) => 'name' in entry && entry.name === name) as Field & { access?: { update?: (args: FieldAccessArgs) => boolean } }

describe('studied marks of study letters (#195)', () => {
  test('are one per learner and study letter', () => {
    expect(ExamStudyMarks.slug).toBe('exam-study-marks')
    expect(named('learner')).toMatchObject({ relationTo: 'users', required: true })
    expect(named('letterKey')).toMatchObject({ required: true, type: 'text' })
    expect(ExamStudyMarks.indexes).toEqual([{ fields: ['learner', 'letterKey'], unique: true }])
  })

  test('a learner reads only their own and writes through the server; admins repoint them', async () => {
    const access = ExamStudyMarks.access ?? {}
    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    for (const operation of ['create', 'update', 'delete'] as const) expect(await access[operation]?.(accessArgs(user('learner')))).toBe(false)
    expect(await access.create?.(accessArgs(user('admin')))).toBe(true)
    expect(await access.read?.(accessArgs(null))).toBe(false)
    expect(named('letterKey').access?.update?.({ req: { user: user('learner') } } as FieldAccessArgs)).toBe(false)
    expect(ExamStudyMarks.hooks?.beforeValidate).toContain(forceLearnerOwner)
  })

  test('are in the account export and deleted with the account', () => {
    expect(accountData).toContainEqual({ collection: 'exam-study-marks', download: 'examStudyMarks', field: 'learner' })
  })
})
