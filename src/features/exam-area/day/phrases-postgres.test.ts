// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PayloadDayPhrases } from './phrases-repository'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** The phrases to read before the exam (#161): chosen from the learner's own phrase cards. */
describe.skipIf(!process.env.DATABASE_URL)('the phrases of the exam day (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let of: (account: TestAccount) => PayloadDayPhrases
  let learner: TestAccount
  let other: TestAccount
  let made = 0
  const phrases: number[] = []

  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute(q: unknown): Promise<unknown> } }).drizzle.execute(query)
  const card = (owner: TestAccount, phrase: number) =>
    run(sql`INSERT INTO "review_cards" ("learner_id", "phrase_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (${owner.id}, ${phrase}, 'phrase', now(), 'new', 0, 0, 0, 0, 0, 0, 0)`)

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('dayphrases161'))
    const { PayloadDayPhrases: Repository } = await import('./phrases-repository')
    of = (account) => new Repository({ id: account.id }, async () => payload)
    await createAccount(payload, 'First Admin', { role: 'admin' })
    for (let index = 0; index < 9; index += 1) {
      const { id } = await payload.create({
        collection: 'exam-phrases',
        data: { _status: 'published', english: `English ${index}`, example: 'Beispiel.', german: `Deutsch ${index}`, purpose: 'complain', register: 'formal' } as never,
        overrideAccess: true,
      })
      phrases.push(id)
    }
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await createAccount(payload, `Day ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
    other = await createAccount(payload, `Day other ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
  })

  test('before any choice: the first six phrase cards; all of them to choose from', async () => {
    for (const phrase of phrases.slice(0, 8)) await card(learner, phrase)
    const { all, chosen } = await of(learner).list()
    expect(all.map(({ german }) => german)).toEqual(phrases.slice(0, 8).map((_, index) => `Deutsch ${index}`))
    expect(chosen.map(({ id }) => id)).toEqual(phrases.slice(0, 6))
    expect(chosen[0]).toEqual({ english: 'English 0', german: 'Deutsch 0', id: phrases[0] })
    expect((await of(other).list()).all).toEqual([])
  })

  test('a choice is kept in its order; only own phrase cards, at most ten; an archived phrase drops out', async () => {
    for (const phrase of phrases.slice(0, 4)) await card(learner, phrase)
    await card(other, phrases[8])
    expect(await of(learner).choose([phrases[2], phrases[0], phrases[8]])).toBe(true)
    expect((await of(learner).list()).chosen.map(({ id }) => id)).toEqual([phrases[2], phrases[0]])
    expect(await of(learner).choose(phrases.slice(0, 11).concat(phrases))).toBe(false)
    expect(await of(learner).choose('1,2')).toBe(false)
    expect(await of(learner).choose([])).toBe(true)
    expect((await of(learner).list()).chosen).toEqual([])

    await of(learner).choose([phrases[1], phrases[3]])
    await payload.update({ collection: 'exam-phrases', data: { lifecycleStatus: 'archived' } as never, id: phrases[3], overrideAccess: true })
    expect((await of(learner).list()).chosen.map(({ id }) => id)).toEqual([phrases[1]])
    await payload.update({ collection: 'exam-phrases', data: { lifecycleStatus: 'active' } as never, id: phrases[3], overrideAccess: true })
  })
})
