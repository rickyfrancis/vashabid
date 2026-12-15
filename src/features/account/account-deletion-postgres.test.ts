// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { AccountService } from './service'
import {
  createAccount,
  createContent,
  everyTable,
  fillAccount,
  PASSWORD,
  rowsNaming,
  type TestContent,
} from './test-support/accounts'

/**
 * Deleting one's own account (#106) on a real Postgres. Runs where a database
 * server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('deleting your own account (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let service: AccountService
  let content: TestContent

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('account106'))
    // Imported once the database is this test's own: the module reads the Payload config.
    service = new (await import('./service')).AccountService()
    content = await createContent(payload)
    await createAccount(payload, 'First Admin', { role: 'admin' })
    await fillAccount(payload, await createAccount(payload, 'Other Learner'), content)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('with the right password leaves the database as if the account had never been', async () => {
    const before = await everyTable(payload)
    const learner = await createAccount(payload, 'Leaving Learner')
    await fillAccount(payload, learner, content)
    await payload.login({ collection: 'users', data: { email: learner.email, password: PASSWORD } })
    const { 'feedback.handled_by_id': _handled, 'import_conflicts.resolved_by_id': _resolved, ...owned } = await rowsNaming(payload, learner.id)
    expect(Object.entries(owned).filter(([, count]) => count === 0)).toEqual([])

    expect(await service.deleteOwnAccount(learner, PASSWORD)).toEqual({ kind: 'deleted' })

    expect(await everyTable(payload)).toEqual(before)
    expect(Object.values(await rowsNaming(payload, learner.id)).every((count) => count === 0)).toBe(true)
  })
})
