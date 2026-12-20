import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ReviewCards } from '../../../collections/ReviewCards'
import { ReviewLogs } from '../../../collections/ReviewLogs'
import { reviewCardTypes } from '../../features/learning/review-types'
import { reviewRatings, schedulerCardStates } from '../../features/learning/scheduler'
import type { AccountStatus, UserRole } from './access'

function user(role: UserRole, id = 7, accountStatus: AccountStatus = 'active') {
  return { accountStatus, collection: 'users', id, role }
}

const accessArgs = (requester: unknown): AccessArgs => ({
  req: { user: requester } as PayloadRequest,
})
const fieldAccessArgs = (requester: unknown) =>
  ({ req: { user: requester } as PayloadRequest }) as FieldAccessArgs

/** The named fields, with rows opened up (rows only lay fields out). */
const flat = (fields: Field[]): Field[] =>
  fields.flatMap((entry) => (entry.type === 'row' ? flat(entry.fields) : [entry]))

function namedField(fields: Field[], name: string): Field {
  const field = flat(fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

const optionValues = (field: Field) => {
  if (field.type !== 'select') throw new Error('not a select')
  return field.options.map((option) => (typeof option === 'string' ? option : option.value))
}

/** The FSRS state every card holds and every log entry records before and after. */
function expectSchedulerState(fields: Field[]) {
  for (const name of ['difficulty', 'elapsedDays', 'lapses', 'learningStep', 'reps', 'scheduledDays', 'stability']) {
    expect(namedField(fields, name)).toMatchObject({ required: true, type: 'number' })
  }
  expect(namedField(fields, 'due')).toMatchObject({ required: true, type: 'date' })
  expect(namedField(fields, 'lastReview')).toMatchObject({ type: 'date' })
  expect(optionValues(namedField(fields, 'state'))).toEqual([...schedulerCardStates])
}

describe('review cards collection', () => {
  const field = (name: string) => namedField(ReviewCards.fields, name)

  test('is current learner state: no drafts, no versions', () => {
    expect(ReviewCards.slug).toBe('review-cards')
    expect(ReviewCards.versions).toBeUndefined()
  })

  test('holds one card per learner, word and card type', () => {
    expect(field('learner')).toMatchObject({ hasMany: false, index: true, relationTo: 'users', required: true })
    expect(field('word')).toMatchObject({ hasMany: false, index: true, relationTo: 'words', required: true })
    expect(optionValues(field('cardType'))).toEqual([...reviewCardTypes])
    expect(field('cardType')).toMatchObject({ required: true })
    // The unique (learner, word, card type) is a partial index since #88 (collocation cards are one per
    // pair): `collections/schema-indexes.ts`, checked on Postgres in `review-cards-postgres.test.ts`.
    expect(ReviewCards.indexes).toBeUndefined()
  })

  test('holds its FSRS state, due time indexed', () => {
    expectSchedulerState(ReviewCards.fields)
    expect(field('due')).toMatchObject({ index: true })
  })

  test('lets nobody but an admin repoint a card at another learner, word or card type', () => {
    for (const name of ['learner', 'word', 'cardType']) {
      const update = (field(name) as { access?: { update?: (args: FieldAccessArgs) => boolean } }).access
        ?.update
      if (!update) throw new Error(`${name} needs update access`)
      expect(update(fieldAccessArgs(user('admin')))).toBe(true)
      expect(update(fieldAccessArgs(user('learner')))).toBe(false)
    }
  })

  test('a learner reads and updates only their own cards; only admins delete; anonymous requests get nothing', async () => {
    const access = ReviewCards.access ?? {}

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

  test('stamps the owner from the request', () => {
    expect((ReviewCards.hooks?.beforeValidate ?? []).map((hook) => hook.name)).toEqual(['forceReviewOwner'])
  })
})

describe('review log collection', () => {
  const field = (name: string) => namedField(ReviewLogs.fields, name)

  test('is a history: no drafts, no versions', () => {
    expect(ReviewLogs.slug).toBe('review-logs')
    expect(ReviewLogs.versions).toBeUndefined()
  })

  test('records the card, learner, word, rating and time of every answer', () => {
    expect(field('learner')).toMatchObject({ index: true, relationTo: 'users', required: true })
    expect(field('card')).toMatchObject({ index: true, relationTo: 'review-cards', required: true })
    expect(field('word')).toMatchObject({ index: true, relationTo: 'words', required: true })
    expect(optionValues(field('rating'))).toEqual([...reviewRatings])
    expect(field('reviewedAt')).toMatchObject({ index: true, required: true, type: 'date' })
  })

  test("records the card's FSRS state before and after the answer", () => {
    for (const name of ['before', 'after']) {
      const group = field(name)
      if (group.type !== 'group') throw new Error(`${name} must be a group`)
      expectSchedulerState(group.fields)
    }
  })

  test("logs each of a card's reviews once", () => {
    expect(field('reviewNumber')).toMatchObject({ min: 1, required: true, type: 'number' })
    expect(ReviewLogs.indexes).toContainEqual({ fields: ['card', 'reviewNumber'], unique: true })
  })

  test('is append-only for the learner: they add and read their own; nobody updates or deletes; admins read', async () => {
    const access = ReviewLogs.access ?? {}

    expect(await access.read?.(accessArgs(user('learner', 7)))).toEqual({ learner: { equals: 7 } })
    expect(await access.read?.(accessArgs(user('admin')))).toBe(true)
    expect(await access.create?.(accessArgs(user('learner')))).toBe(true)
    for (const requester of [user('learner'), user('editor'), user('admin')]) {
      expect(await access.update?.(accessArgs(requester))).toBe(false)
      expect(await access.delete?.(accessArgs(requester))).toBe(false)
    }
    for (const operation of ['create', 'read'] as const) {
      expect(await access[operation]?.(accessArgs(null))).toBe(false)
      expect(await access[operation]?.(accessArgs(user('learner', 7, 'suspended')))).toBe(false)
    }
  })

  test("stamps the owner, then refuses an entry for another learner's card", () => {
    expect((ReviewLogs.hooks?.beforeValidate ?? []).map((hook) => hook.name)).toEqual(['forceReviewOwner'])
    expect((ReviewLogs.hooks?.beforeChange ?? []).map((hook) => hook.name)).toEqual(['requireOwnCard'])
  })
})
