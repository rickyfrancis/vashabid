// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/**
 * The preview switch and the account's look, through the REST routes the app serves, on a real Postgres. Runs where a
 * database server is configured; the database is its own and dropped after.
 */
const url = process.env.DATABASE_URL

const current = vi.hoisted(() => ({ payload: null as unknown, user: null as unknown, revalidated: [] as string[] }))
vi.mock('next/cache', () => ({
  revalidateTag: (tag: string) => void current.revalidated.push(tag),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))
vi.mock('@/features/auth/session.server', () => ({ getSession: async () => (current.user ? { user: current.user } : null) }))
vi.mock('@/lib/payload', () => ({ getPayloadClient: async () => current.payload }))

describe.skipIf(!url)('the design preview switch and the look of an account (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  const accounts = {} as Record<'admin' | 'editor' | 'learner' | 'other', ApiAccount>

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('design168'))
    current.payload = payload
    api = restApi(payload)
    accounts.learner = await api.account('design learner', 'learner')
    accounts.other = await api.account('design other', 'learner')
    accounts.editor = await api.account('design editor', 'editor')
    accounts.admin = await api.account('design admin', 'admin')
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test.each([
    ['visitor', null, 403],
    ['learner', 'learner', 403],
    ['editor', 'editor', 403],
    ['admin', 'admin', 200],
  ] as const)('reading the global: %s gets %i', async (_name, role, status) => {
    expect((await api.call('GET', 'globals/design-preview', role ? accounts[role] : null)).status).toBe(status)
  })

  test.each([
    ['visitor', null, 403],
    ['learner', 'learner', 403],
    ['editor', 'editor', 403],
    ['admin', 'admin', 200],
  ] as const)('switching an area on: %s gets %i', async (_name, role, status) => {
    const answer = await api.call('POST', 'globals/design-preview', role ? accounts[role] : null, { frame: false, exam: false, players: false })
    expect(answer.status).toBe(status)
  })

  test('a learner can set their own theme, mode and text size, and nobody else’s', async () => {
    const mine = await api.call('PATCH', `users/${accounts.learner.id}`, accounts.learner, { theme: 'native', colorMode: 'dark', textSize: 'large' })
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    expect(mine.body.doc).toMatchObject({ theme: 'native', colorMode: 'dark', textSize: 'large' })

    const theirs = await api.call('PATCH', `users/${accounts.other.id}`, accounts.learner, { theme: 'quiet' })
    expect(theirs.status).toBeGreaterThanOrEqual(400)
    const untouched = await payload.findByID({ collection: 'users', id: accounts.other.id, overrideAccess: true })
    expect(untouched.theme ?? null).toBeNull()
  })

  test('a value nobody offers is refused', async () => {
    const answer = await api.call('PATCH', `users/${accounts.learner.id}`, accounts.learner, { theme: 'neon' })
    expect(answer.status).toBeGreaterThanOrEqual(400)
  })

  test('an area switched on by an admin reaches a learner and a visitor, the others stay off', async () => {
    const { newDesign } = await import('./rollout.server')
    const off = await api.call('POST', 'globals/design-preview', accounts.admin, { frame: false, exam: false, players: false })
    expect(off.status).toBe(200)
    current.user = { id: accounts.learner.id, role: 'learner' }
    expect(await newDesign('exam')).toBe(false)

    const on = await api.call('POST', 'globals/design-preview', accounts.admin, { exam: true })
    expect(on.status).toBe(200)
    expect(await newDesign('exam')).toBe(true)
    expect(await newDesign('frame')).toBe(false)
    expect(await newDesign('exam', null)).toBe(true)

    current.user = { id: accounts.admin.id, role: 'admin' }
    expect(await newDesign('players')).toBe(true)
  })

  test('saving the global tells the cache to forget it', async () => {
    current.revalidated.length = 0
    const answer = await api.call('POST', 'globals/design-preview', accounts.admin, { players: true })
    expect(answer.status).toBe(200)
    expect(current.revalidated).toContain('design-preview')
  })
})
