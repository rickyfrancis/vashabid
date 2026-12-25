// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { heldWrite } from '@/features/account-links/test-support/app'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import { hasFeature } from './features'

const request = vi.hoisted(() => {
  // Read when the collections are loaded.
  Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' })
  return { headers: new Headers() }
})
vi.mock('next/headers', () => ({ headers: async () => request.headers }))

/** Features an admin switches on for one account (#130). */
describe.skipIf(!process.env.DATABASE_URL)('the features of an account (real Postgres)', () => {
  let close: () => Promise<void>
  let payload: Payload
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount
  let learner: ApiAccount
  let made = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('features130'))
    api = restApi(payload)
    admin = await api.account('feature-admin', 'admin')
  }, 180_000)
  afterAll(() => close?.(), 60_000)
  beforeEach(async () => {
    learner = await api.account(`feature-learner-${(made += 1)}`, 'learner')
  })

  const stored = async (id: number) => (await payload.findByID({ collection: 'users', id, overrideAccess: true })).features ?? []
  const examsStored = async (id: number) => (await payload.findByID({ collection: 'users', id, overrideAccess: true })).exams ?? []
  const set = (as: ApiAccount | null, id: number, data: object) => api.call('PATCH', `users/${id}`, as, data)
  /** What the site makes of a request with this account's session. */
  async function session(account: ApiAccount) {
    request.headers = new Headers({ cookie: `payload-token=${account.token}` })
    const { getSession } = await import('@/features/auth/session.server')
    return getSession()
  }

  test('are off for every new account, admins too', async () => {
    const admins = await api.call('POST', 'users', admin, { email: 'second-admin@example.com', password: 'a-long-enough-password', role: 'admin', supportMode: 'en', uiLocale: 'en' })

    for (const id of [admin.id, learner.id, admins.body.doc.id]) expect(await stored(id)).toEqual([])
    expect(hasFeature((await session(admin))?.user, 'ai')).toBe(false)
  })

  test('count from the next request, without a new sign-in, on and off', async () => {
    expect(hasFeature((await session(learner))?.user, 'ai')).toBe(false)

    expect((await set(admin, learner.id, { features: ['ai'] })).status).toBe(200)
    const user = (await session(learner))?.user
    expect(hasFeature(user, 'ai')).toBe(true)

    await set(admin, learner.id, { features: [] })
    expect(hasFeature((await session(learner))?.user, 'ai')).toBe(false)
  })

  test('are not in the session token', async () => {
    await set(admin, learner.id, { features: ['ai'] })
    const { token } = await payload.login({ collection: 'users', data: { email: learner.email, password: 'a-long-enough-password' } })

    expect(Object.keys(JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString()))).not.toContain('features')
  })

  test('are given by no account to itself or another, by any route', async () => {
    const editor = await api.account(`feature-editor-${made}`, 'editor')
    const features = ['ai']

    await set(learner, learner.id, { displayName: 'Renamed', features })
    await set(editor, editor.id, { features })
    await set(editor, learner.id, { features })
    await set(null, learner.id, { features })
    await api.call('PATCH', `users?where[id][equals]=${learner.id}`, learner, { features })
    await api.call('PATCH', `users?where[id][equals]=${learner.id}`, editor, { features })
    const signup = { displayName: 'Greedy', password: 'a-long-enough-password', supportMode: 'en', uiLocale: 'en' }
    const visitor = await api.call('POST', 'users', null, { ...signup, email: `greedy-${made}@example.com`, features })
    const byEditor = await api.call('POST', 'users', editor, { ...signup, email: `greedy-too-${made}@example.com`, features })
    const own = { collection: 'users' as const, data: { features } as never, id: learner.id, overrideAccess: false }
    await payload.update({ ...own, user: { ...(await payload.findByID({ collection: 'users', id: learner.id })), collection: 'users' } })
    // As GraphQL would, past the field's access.
    const unguarded = await payload.create({ collection: 'users', data: { ...signup, email: `greedy-three-${made}@example.com`, features } as never, overrideAccess: true })

    expect((await payload.findByID({ collection: 'users', id: learner.id })).displayName).toBe('Renamed')
    for (const id of [learner.id, editor.id, visitor.body.doc.id, byEditor.body.doc.id, unguarded.id]) expect(await stored(Number(id))).toEqual([])
  })

  test('are shown to admins only', async () => {
    const editor = await api.account(`feature-reader-${made}`, 'editor')
    await set(admin, learner.id, { features: ['ai'] })
    await set(admin, editor.id, { features: ['ai'] })

    expect((await api.call('GET', `users/${learner.id}`, admin)).body.features).toEqual(['ai'])
    for (const [as, route] of [
      [learner, `users/${learner.id}`],
      [editor, `users/${learner.id}`],
      [editor, `users/${editor.id}`],
    ] as const) {
      const { body, status } = await api.call('GET', route, as)
      expect([status, Object.keys(body).includes('features')]).toEqual([200, false])
    }
    // Nor can they be searched for.
    expect((await api.call('GET', 'users?where[features][contains]=ai', editor)).status).toBeGreaterThanOrEqual(400)
  })

  test('take no other values', async () => {
    expect((await set(admin, learner.id, { features: ['everything'] })).status).toBe(400)
  })

  test('and role and suspension stay as the admin decided, when a sign-in from before is still being written', async () => {
    await set(admin, learner.id, { features: ['ai'] })
    const { release, waiting } = heldWrite(payload)
    const login = payload.login({ collection: 'users', data: { email: learner.email, password: 'a-long-enough-password' } })
    await waiting

    await set(admin, learner.id, { accountStatus: 'suspended', features: [], role: 'editor' })
    release()
    await login

    expect(await payload.findByID({ collection: 'users', id: learner.id })).toMatchObject({ accountStatus: 'suspended', features: [], role: 'editor' })
  })

  test('and the exams and the start page (#213) too: a revoked exam stays revoked, a new one stays granted', async () => {
    await set(admin, learner.id, { exams: ['lid'] })
    const { release, waiting } = heldWrite(payload)
    const login = payload.login({ collection: 'users', data: { email: learner.email, password: 'a-long-enough-password' } })
    await waiting

    await set(admin, learner.id, { exams: ['dtz-b1'], startPage: 'dtz-b1' })
    release()
    await login

    expect(await payload.findByID({ collection: 'users', id: learner.id })).toMatchObject({ exams: ['dtz-b1'], startPage: 'dtz-b1' })
  })

  test('and the exams (#213) are granted by admins only, to none by default, and count from the next request', async () => {
    const editor = await api.account(`exam-editor-${made}`, 'editor')
    const exams = ['dtz-b1', 'lid']
    await set(learner, learner.id, { exams })
    await set(editor, learner.id, { exams })
    const visitor = await api.call('POST', 'users', null, { displayName: 'Greedy', email: `exam-greedy-${made}@example.com`, exams, password: 'a-long-enough-password', supportMode: 'en', uiLocale: 'en' })
    for (const id of [learner.id, Number(visitor.body.doc.id)]) expect(await examsStored(id)).toEqual([])

    expect((await set(admin, learner.id, { exams: ['lid'] })).status).toBe(200)
    expect((await session(learner))?.user.exams).toEqual(['lid'])
    expect((await set(admin, learner.id, { exams: ['telc'] })).status).toBe(400)
    expect(Object.keys((await api.call('GET', `users/${learner.id}`, learner)).body)).not.toContain('exams')
  })

  test('and the start page (#213) is the regular home until the learner chooses, and only a home or an exam', async () => {
    const startPage = async () => (await payload.findByID({ collection: 'users', id: learner.id })).startPage
    expect(await startPage()).toBe('home')
    expect((await set(learner, learner.id, { startPage: 'lid' })).status).toBe(200)
    expect([await startPage(), (await session(learner))?.user.startPage]).toEqual(['lid', 'lid'])
    expect((await set(learner, learner.id, { startPage: '/elsewhere' })).status).toBe(400)
  })
})
