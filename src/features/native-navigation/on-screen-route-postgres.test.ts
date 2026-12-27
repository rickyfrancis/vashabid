// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import type { OnScreenRequest } from './on-screen-request'
import { aheadFixture, recordWrites, type AheadFixture } from './test-support/ahead-fixture'
import { renderPage } from './test-support/render-page'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

const request = vi.hoisted(() => ({ after: [] as Promise<unknown>[], asked: [] as Record<string, unknown>[], handIn: null as null | (() => Promise<void>), token: '' }))

vi.mock('@/features/exam-area/overdue', async (actual) => {
  const real = await actual<typeof import('@/features/exam-area/overdue')>()
  return { ...real, handInOverdue: async (...args: Parameters<typeof real.handInOverdue>) => (request.handIn ? request.handIn() : real.handInOverdue(...args)) }
})

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(request.token ? { Authorization: `JWT ${request.token}` } : {}),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (work: unknown) => work }))
vi.mock('next/server', async (actual) => ({
  ...(await actual<typeof import('next/server')>()),
  after: (work: (() => unknown) | Promise<unknown>) => void request.after.push(Promise.resolve(typeof work === 'function' ? work() : work)),
}))
vi.mock('next/navigation', async (actual) => ({
  ...(await actual<typeof import('next/navigation')>()),
  useParams: () => ({ locale: 'en' }),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: () => {}, push: () => {}, refresh: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))
// What a page asks to have stored once it is on screen.
vi.mock('./on-screen', () => ({ OnScreen: (props: Record<string, unknown>) => (request.asked.push(props), null) }))

/** What a page worked out without storing it is stored once it is on the learner's screen (#221). */
describe.skipIf(!process.env.DATABASE_URL)('the request of a page that is on screen (real Postgres)', () => {
  let fixture: AheadFixture
  let made = 0

  beforeAll(async () => {
    fixture = await aheadFixture('onscreen221')
  }, 240_000)
  afterAll(() => fixture?.close())

  const learner = async () => {
    made += 1
    const account = await fixture.addLearner(`screen-learner-${made}`)
    request.token = account.token
    return account
  }

  /** The page is rendered, as when it is fetched ahead: what it would ask for once shown. */
  async function fetched(address: string): Promise<OnScreenRequest> {
    request.asked.length = 0
    await renderPage(address)
    expect(request.asked.length).toBeGreaterThan(0)
    return Object.assign({}, ...request.asked) as OnScreenRequest
  }

  async function post(body: unknown, headers: Record<string, string> = { 'Content-Type': 'application/json' }) {
    const { onScreen } = await import('./on-screen-route.server')
    const response = await onScreen(new Request('http://localhost/en/on-screen', { body: JSON.stringify(body), headers, method: 'POST' }))
    await Promise.all(request.after.splice(0))
    return response
  }
  const send = async (body: unknown, headers?: Record<string, string>) => (await post(body, headers)).status

  const rows = async (collection: 'exam-attempts' | 'exam-profiles' | 'progress-snapshots', account: { id: number | string }) =>
    (await fixture.payload.find({ collection, depth: 0, overrideAccess: true, pagination: false, sort: 'id', where: { learner: { equals: account.id } } })).docs as unknown as Record<string, unknown>[]

  const open = async (account: { id: number | string }) => (await rows('exam-attempts', account)).filter(({ finishedAt }) => !finishedAt).map(({ kind }) => kind)

  test('Today: the plan that was shown is stored, what is overdue handed in, the snapshot kept', async () => {
    const account = await learner()
    const asked = await fetched('/exams/dtz-b1')
    expect(await open(account)).toHaveLength(3)
    expect((await rows('exam-profiles', account))[0]?.plannedDay ?? null).toBeNull()

    expect(await send(asked)).toBe(204)
    expect(await open(account)).toEqual([])
    const [profile] = await rows('exam-profiles', account)
    expect(profile!.plannedDay).toBeTruthy()
    expect(profile!.shown).not.toEqual([])
    expect(await rows('progress-snapshots', account)).toHaveLength(1)

    // Again, and twice at once: nothing changes any more.
    const stored = await rows('exam-attempts', account)
    expect(await Promise.all([send(asked), send(asked)])).toEqual([204, 204])
    expect(await rows('exam-attempts', account)).toEqual(stored)
    expect((await rows('exam-profiles', account))[0]!.plannedFrom).toEqual(profile!.plannedFrom)
  }, 120_000)

  test.each(['/exams/dtz-b1/practise', '/exams/dtz-b1/results', '/exams/lid'])('%s: what is overdue is handed in', async (address) => {
    const account = await learner()
    expect(await send(await fetched(address))).toBe(204)
    expect(await open(account)).toEqual([])
  }, 120_000)

  test.each(['/exams/dtz-b1/words', '/grammar'])('%s: the day’s progress snapshot is kept', async (address) => {
    const account = await learner()
    const asked = await fetched(address)
    expect(await rows('progress-snapshots', account)).toEqual([])
    expect(await send(asked)).toBe(204)
    expect(await rows('progress-snapshots', account)).toHaveLength(1)
  }, 120_000)

  test('the learner comes from the session: another learner’s plan, or a changed one, is not stored', async () => {
    await learner()
    const { plan } = await fetched('/exams/dtz-b1')
    const other = await learner()
    expect(await send({ plan })).toBe(204)
    expect(await send({ plan: `${plan}x` })).toBe(204)
    expect((await rows('exam-profiles', other))[0]?.plannedDay ?? null).toBeNull()
  }, 120_000)

  // A page shown from the router's cache is rendered again meanwhile: the plan must be there first.
  test('the plan is stored before anything else, and a step that fails does not stop the others', async () => {
    const account = await learner()
    const asked = await fetched('/exams/dtz-b1')
    let plannedAtHandIn: unknown = null
    request.handIn = async () => {
      plannedAtHandIn = (await rows('exam-profiles', account))[0]?.plannedDay ?? null
      throw new Error('The hand-in failed')
    }
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await send(asked)).toBe(500)
    } finally {
      request.handIn = null
      logged.mockRestore()
    }
    expect(plannedAtHandIn).toBeTruthy()
    expect(await rows('progress-snapshots', account)).toHaveLength(1)
  }, 120_000)

  test('two tabs with different plans: the one whose plan is not the stored one is told so', async () => {
    const account = await learner()
    const first = await fetched('/exams/dtz-b1')
    // Something changed before the second tab was rendered.
    await fixture.payload.update({ collection: 'users', id: account.id, data: { exams: ['dtz-b1'] }, overrideAccess: true })
    const second = await fetched('/exams/dtz-b1')
    expect(second.plan).not.toBe(first.plan)
    expect(await send(first)).toBe(204)
    const told = await post(second)
    expect(told.status).toBe(200)
    expect(await told.json()).toEqual({ planDiffers: true })
    // Rendered anew, it has the stored plan: it sends none, or one that is then the stored one.
    expect(await send(await fetched('/exams/dtz-b1'))).toBe(204)
  }, 120_000)

  test('nothing is done for a visitor, or for what is not JSON', async () => {
    const account = await learner()
    const recording = await recordWrites(fixture.payload)
    try {
      expect(await send({ snapshot: true }, { 'Content-Type': 'text/plain' })).toBe(415)
      request.token = ''
      expect(await send({ snapshot: true })).toBe(401)
      expect(recording.writes).toEqual([])
    } finally {
      recording.stop()
    }
    expect(await open(account)).toHaveLength(3)
  }, 120_000)
})
