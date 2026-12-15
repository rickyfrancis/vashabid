// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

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

  const userRow = (id: number) =>
    payload.findByID({ collection: 'users', depth: 0, disableErrors: true, id, overrideAccess: true, showHiddenFields: true })

  test('with a wrong password changes nothing but the count toward the login lock', async () => {
    const learner = await createAccount(payload, 'Mistyping Learner')
    await fillAccount(payload, learner, content)
    const before = await everyTable(payload)

    expect(await service.deleteOwnAccount(learner, 'not-the-password')).toEqual({ kind: 'wrong-password' })

    const { users: usersBefore, ...othersBefore } = before
    const { users: usersAfter, ...othersAfter } = await everyTable(payload)
    expect(othersAfter).toEqual(othersBefore)
    expect(usersAfter).toHaveLength(usersBefore.length)
    expect(await userRow(learner.id)).toMatchObject({ lockUntil: null, loginAttempts: 1 })
  })

  test('is refused once five wrong passwords have locked the account, with the right one too', async () => {
    const learner = await createAccount(payload, 'Locked Learner')
    for (let attempt = 1; attempt <= 5; attempt += 1) await service.deleteOwnAccount(learner, 'not-the-password')

    expect(await service.deleteOwnAccount(learner, PASSWORD)).toEqual({ kind: 'locked' })
    await expect(payload.login({ collection: 'users', data: { email: learner.email, password: PASSWORD } })).rejects.toThrow(/locked/)
    expect(await userRow(learner.id)).not.toBeNull()
  })

  test('needs a password', async () => {
    const learner = await createAccount(payload, 'Hasty Learner')

    expect(await service.deleteOwnAccount(learner, '')).toEqual({ kind: 'wrong-password' })
    expect(await userRow(learner.id)).toMatchObject({ loginAttempts: 0 })
  })

  test('that fails halfway leaves everything in place, with no session of its own', async () => {
    const learner = await createAccount(payload, 'Staying Learner')
    await fillAccount(payload, learner, content)
    const before = await everyTable(payload)
    // The last of the account's data is gone by now, the user row not yet.
    const deleteOne = vi.spyOn(payload.db, 'deleteOne').mockRejectedValueOnce(new Error('connection lost'))

    await expect(service.deleteOwnAccount(learner, PASSWORD)).rejects.toThrow('connection lost')

    expect(deleteOne).toHaveBeenCalledOnce()
    expect(await everyTable(payload)).toEqual(before)
  })

  test('signs the account out on every device', async () => {
    const learner = await createAccount(payload, 'Two Devices')
    const logIn = () => payload.login({ collection: 'users', data: { email: learner.email, password: PASSWORD } })
    const devices = [await logIn(), await logIn()]
    const signedIn = async (token?: string) =>
      (await payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })).user !== null
    expect(await Promise.all(devices.map(({ token }) => signedIn(token)))).toEqual([true, true])

    await service.deleteOwnAccount(learner, PASSWORD)

    expect(await Promise.all(devices.map(({ token }) => signedIn(token)))).toEqual([false, false])
  })

  describe('while something else happens to the account', () => {
    /** Holds the deletion at its last step, with everything but the user row gone, until `release`. */
    function heldDeletion() {
      const deleteOne = payload.db.deleteOne.bind(payload.db)
      let release = () => {}
      let reached = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      const atLastStep = new Promise<void>((resolve) => (reached = resolve))
      vi.spyOn(payload.db, 'deleteOne').mockImplementationOnce(async (args) => {
        reached()
        await held
        return deleteOne(args)
      })
      return { atLastStep, release }
    }

    /** Long enough for a statement to reach Postgres and wait there. */
    const aMoment = () => new Promise((resolve) => setTimeout(resolve, 300))

    test('a second request with the right password finds it gone', async () => {
      const before = await everyTable(payload)
      const learner = await createAccount(payload, 'Double Click')
      await fillAccount(payload, learner, content)
      const { atLastStep, release } = heldDeletion()

      const first = service.deleteOwnAccount(learner, PASSWORD)
      await atLastStep
      const second = service.deleteOwnAccount(learner, PASSWORD)
      await aMoment()
      release()

      expect(await Promise.all([first, second])).toEqual([{ kind: 'deleted' }, { kind: 'deleted' }])
      expect(await everyTable(payload)).toEqual(before)
    })

    test('a login on another device does not bring it back', async () => {
      const before = await everyTable(payload)
      const learner = await createAccount(payload, 'Late Login')
      const { atLastStep, release } = heldDeletion()

      const deletion = service.deleteOwnAccount(learner, PASSWORD)
      await atLastStep
      const login = payload.login({ collection: 'users', data: { email: learner.email, password: PASSWORD } }).catch(() => null)
      await aMoment()
      release()

      expect(await deletion).toEqual({ kind: 'deleted' })
      const late = await login
      expect(await everyTable(payload)).toEqual(before)
      expect((await payload.auth({ headers: new Headers({ Authorization: `JWT ${late?.token}` }) })).user).toBeNull()
    })

    test('a word added on another device does not make it fail', async () => {
      const before = await everyTable(payload)
      const learner = await createAccount(payload, 'Busy Learner')
      const { atLastStep, release } = heldDeletion()

      const deletion = service.deleteOwnAccount(learner, PASSWORD)
      await atLastStep
      const added = payload
        .create({
          collection: 'vocabulary',
          data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner: learner.id, word: content.word } as never,
          overrideAccess: true,
        })
        .then(() => 'added', () => 'refused')
      await aMoment()
      release()

      expect(await deletion).toEqual({ kind: 'deleted' })
      expect(await added).toBe('refused')
      expect(await everyTable(payload)).toEqual(before)
    })
  })
})
