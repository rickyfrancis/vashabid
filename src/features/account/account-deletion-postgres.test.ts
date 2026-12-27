// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'
import type { AccountService } from './service'
import {
  createAccount,
  createContent,
  everyTable,
  fillAccount,
  PASSWORD,
  rowsNaming,
  sendFeedback,
  type TestAccount,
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
  /** The service of another server process, which takes no turns with this one's. */
  let otherProcess: AccountService
  let content: TestContent

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('account106'))
    // Imported once the database is this test's own: the module reads the Payload config.
    const { AccountService, Turns } = await import('./service')
    service = new AccountService()
    otherProcess = new AccountService(undefined, new Turns())
    content = await createContent(payload)
    await createAccount(payload, 'First Admin', { role: 'admin' })
    await fillAccount(payload, await createAccount(payload, 'Other Learner'), content)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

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

  test('with the right password leaves the database as if the account had never been', async () => {
    const before = await everyTable(payload)
    const learner = await createAccount(payload, 'Leaving Learner', { exams: ['dtz-b1', 'lid'], features: ['ai'] })
    await fillAccount(payload, learner, content)
    await payload.login({ collection: 'users', data: { email: learner.email, password: PASSWORD } })
    // The fixture fills every field but those of documents that stay (`emptiedWithAccount`).
    const filled = await rowsNaming(payload, learner.id)
    // And who reviewed a document's Bangla (#43): the document stays.
    expect(Object.keys(filled).filter((column) => filled[column] === 0)).toEqual([
      '_examples_v.version_review_bangla_reviewed_by_id',
      '_grammar_topics_v.version_review_bangla_reviewed_by_id',
      '_memory_hooks_v.version_review_bangla_reviewed_by_id',
      '_phrases_v.version_review_bangla_reviewed_by_id',
      '_reading_pool_v.version_review_bangla_reviewed_by_id',
      '_scenarios_v.version_review_bangla_reviewed_by_id',
      '_topic_tags_v.version_review_bangla_reviewed_by_id',
      '_words_v.version_review_bangla_reviewed_by_id',
      'examples.review_bangla_reviewed_by_id',
      'feedback.handled_by_id',
      'feedback.sender_id',
      'grammar_topics.review_bangla_reviewed_by_id',
      'import_conflicts.resolved_by_id',
      'memory_hooks.review_bangla_reviewed_by_id',
      'phrases.review_bangla_reviewed_by_id',
      'reading_pool.review_bangla_reviewed_by_id',
      'scenarios.review_bangla_reviewed_by_id',
      'topic_tags.review_bangla_reviewed_by_id',
      'words.review_bangla_reviewed_by_id',
    ])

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

  test('with many wrong passwords at once answers them all', async () => {
    // More than the database pool has connections (10).
    const learners = await Promise.all(Array.from({ length: 12 }, (_, index) => createAccount(payload, `Crowd Learner ${index}`)))

    const answers = await Promise.all(learners.map((learner) => service.deleteOwnAccount(learner, 'not-the-password')))

    expect(answers).toEqual(learners.map(() => ({ kind: 'wrong-password' })))
  }, 20_000)

  test("checks the password of the account it deletes, not of whoever has its old address now", async () => {
    const moved = await createAccount(payload, 'Old Address')
    await payload.update({ collection: 'users', data: { email: 'new-address@example.com' }, id: moved.id, overrideAccess: true })
    const newcomer = await createAccount(payload, 'Old Address')
    expect(newcomer.email).toBe(moved.email)
    const password = 'the-password-of-the-newcomer'
    await payload.update({ collection: 'users', data: { password }, id: newcomer.id, overrideAccess: true })
    for (const account of [moved, newcomer]) await fillAccount(payload, account, content)
    // A login that succeeds sets this count back.
    await expect(payload.login({ collection: 'users', data: { email: newcomer.email, password: 'not-the-password' } })).rejects.toThrow()
    const before = await everyTable(payload)

    // The address as it was when the deletion was asked for.
    expect(await service.deleteOwnAccount(moved, password)).toEqual({ kind: 'wrong-password' })

    expect(await everyTable(payload)).toEqual(before)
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

  describe('keeps the feedback', () => {
    const read = (id: number) => payload.findByID({ collection: 'feedback', depth: 0, id, overrideAccess: true })

    test('it sent, without the sender and the address they gave, whatever the address is', async () => {
      const sender = await createAccount(payload, 'Moving Learner')
      const addresses = [sender.email, 'another-address@example.com', undefined]
      const sent = await Promise.all(
        addresses.map((email, index) => sendFeedback(payload, content, { email, message: `Report number ${index} of a learner.` }, sender)),
      )
      const before = await Promise.all(sent.map(read))
      expect(before.map((report) => report.sender)).toEqual([sender.id, sender.id, sender.id])
      // The account's address is another one now.
      const moved = { ...sender, email: 'moved-learner@example.com' }
      await payload.update({ collection: 'users', data: { email: moved.email }, id: sender.id, overrideAccess: true })

      expect(await service.deleteOwnAccount(moved, PASSWORD)).toEqual({ kind: 'deleted' })

      expect(await Promise.all(sent.map(read))).toEqual(before.map((report) => ({ ...report, email: null, sender: null })))
    })

    test("of a visitor whose address somebody else signed up with, with the address", async () => {
      const email = 'taken-address@example.com'
      const sent = await sendFeedback(payload, content, { email, message: 'Please write me when it is fixed.' }, null)
      const before = await read(sent)
      const impostor = await createAccount(payload, 'Taken Address')
      expect(impostor.email).toBe(email)

      expect(await service.deleteOwnAccount(impostor, PASSWORD)).toEqual({ kind: 'deleted' })

      expect(await read(sent)).toEqual(before)
      expect(before).toMatchObject({ email, sender: null })
    })
  })

  test('keeps the work it did for others, without its name', async () => {
    const editor = await createAccount(payload, 'Leaving Editor', { role: 'editor' })
    const feedback = await sendFeedback(payload, content, { email: 'a-reporter@example.com', message: 'Please add a recording.' }, null)
    await payload.update({ collection: 'feedback', data: { handledBy: editor.id }, id: feedback, overrideAccess: true })
    const { id: conflict } = await payload.create({
      collection: 'import-conflicts',
      data: {
        collection: 'words',
        document: { relationTo: 'words', value: content.word },
        importKey: 'Strand|noun',
        title: 'der Strand',
        incomingFingerprint: 'abc',
        incomingValues: {},
        resolvedBy: editor.id,
        status: 'open',
        worterVersion: '1',
      } as never,
      overrideAccess: true,
    })
    const read = (collection: 'feedback' | 'import-conflicts', id: number) =>
      payload.findByID({ collection, depth: 0, id, overrideAccess: true })
    const [handled, resolved] = [await read('feedback', feedback), await read('import-conflicts', conflict)]
    expect([handled, resolved]).toMatchObject([{ handledBy: editor.id }, { resolvedBy: editor.id }])

    expect(await service.deleteOwnAccount(editor, PASSWORD)).toEqual({ kind: 'deleted' })

    // The reporter's address is theirs, not the editor's.
    expect(await read('feedback', feedback)).toEqual({ ...handled, handledBy: null })
    expect(await read('import-conflicts', conflict)).toEqual({ ...resolved, resolvedBy: null })
  })

  describe('while something else happens to the account', () => {
    test('a second request with the right password finds it gone', async () => {
      const before = await everyTable(payload)
      const learner = await createAccount(payload, 'Double Click')
      await fillAccount(payload, learner, content)
      const { atLastStep, release } = heldDeletion()

      const first = service.deleteOwnAccount(learner, PASSWORD)
      await atLastStep
      const second = otherProcess.deleteOwnAccount(learner, PASSWORD)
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

    test.each([
      ['the learner', (learner: TestAccount) => service.deleteOwnAccount(learner, PASSWORD)],
      ['an admin', ({ id }: TestAccount) => payload.delete({ collection: 'users', id, overrideAccess: true })],
    ])('a word added on another device does not make it fail, when %s deletes it', async (by, deleteAccount) => {
      const before = await everyTable(payload)
      const learner = await createAccount(payload, `Busy Learner of ${by}`)
      const { atLastStep, release } = heldDeletion()

      const deletion = deleteAccount(learner)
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

      await deletion
      expect(await added).toBe('refused')
      expect(await everyTable(payload)).toEqual(before)
    })
  })

  describe('when an admin leaves', () => {
    const activeAdmins = async () =>
      (
        await payload.find({
          collection: 'users',
          overrideAccess: true,
          pagination: false,
          where: { and: [{ role: { equals: 'admin' } }, { accountStatus: { equals: 'active' } }] },
        })
      ).docs.map(({ email }) => email)

    test('the last active admin cannot', async () => {
      const [email] = await activeAdmins()
      const { docs } = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: email } } })
      await createAccount(payload, 'Suspended Admin', { accountStatus: 'suspended', role: 'admin' })
      const before = await everyTable(payload)

      expect(await service.deleteOwnAccount({ email, id: docs[0].id }, PASSWORD)).toEqual({ kind: 'last-admin' })

      expect(await everyTable(payload)).toEqual(before)
    })

    test('one of two can, and of two at once only one', async () => {
      const second = await createAccount(payload, 'Second Admin', { role: 'admin' })
      const third = await createAccount(payload, 'Third Admin', { role: 'admin' })
      expect(await service.deleteOwnAccount(third, PASSWORD)).toEqual({ kind: 'deleted' })

      const { docs } = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: 'first-admin@example.com' } } })
      const first = { email: docs[0].email, id: Number(docs[0].id) }
      const { atLastStep, release } = heldDeletion()
      const deletion = service.deleteOwnAccount(first, PASSWORD)
      await atLastStep
      const overlapping = otherProcess.deleteOwnAccount(second, PASSWORD)
      await aMoment()
      release()

      expect(await Promise.all([deletion, overlapping])).toEqual([{ kind: 'deleted' }, { kind: 'last-admin' }])
      expect(await activeAdmins()).toHaveLength(1)
    })

    test('the admin area refuses to delete the last one, alone or among others, and then nothing changes', async () => {
      const api = restApi(payload)
      const acting = await api.account('acting admin', 'admin')
      const colleague = await createAccount(payload, 'Extra Admin', { role: 'admin' })
      const learner = await createAccount(payload, 'Selected Learner')
      const { docs } = await payload.find({ collection: 'users', overrideAccess: true, pagination: false, where: { role: { equals: 'admin' } } })
      const admins = docs.map(({ id }) => Number(id))
      expect(admins).toEqual(expect.arrayContaining([acting.id, colleague.id]))
      for (const id of [...admins, learner.id]) await fillAccount(payload, { email: `selected-${id}`, id }, content)
      const remove = (where: string) => api.call('DELETE', `users${where}`, acting)
      const refusal = { errors: [{ message: expect.stringMatching(/last active admin/i) }] }

      // Every admin, with a learner among them.
      const before = await everyTable(payload)
      expect(await remove(`?where[id][in]=${[learner.id, ...admins].join(',')}`)).toMatchObject({ body: refusal, status: 403 })
      expect(await everyTable(payload)).toEqual(before)

      // All but the one who deletes.
      const others = [learner.id, ...admins.filter((id) => id !== acting.id)]
      expect(await remove(`?where[id][in]=${others.join(',')}`)).toMatchObject({ body: { errors: [] }, status: 200 })
      expect(await activeAdmins()).toEqual([acting.email])

      const alone = await everyTable(payload)
      expect(await remove(`/${acting.id}`)).toMatchObject({ body: refusal, status: 403 })
      expect(await everyTable(payload)).toEqual(alone)
    }, 20_000)

    test('nobody else learns from a refusal who the last one is', async () => {
      const api = restApi(payload)
      const learner = await api.account('curious learner', 'learner')
      const [email] = await activeAdmins()
      const before = await everyTable(payload)

      for (const as of [null, learner]) {
        const answers = []
        for (const guess of [email, 'nobody@example.com']) {
          const { body, status } = await api.call('DELETE', `users?where[email][equals]=${guess}`, as)
          answers.push({ body, status })
        }
        expect(answers[0]).toEqual(answers[1])
        expect(answers[0].status).toBe(403)
      }
      expect(await everyTable(payload)).toEqual(before)
    })
  })
})
