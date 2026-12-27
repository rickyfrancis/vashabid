// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { examsOf } from '@/features/account-features/features'
import { frameNavigation, pagesAhead } from '@/components/frame/navigation'
import { isFetchedAhead } from './fetched-ahead'
import { aheadFixture, recordWrites, type AheadFixture } from './test-support/ahead-fixture'
import { renderPage } from './test-support/render-page'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** What Next.js gives a request: whose it is, its cookies, and what to do after the response. */
const request = vi.hoisted(() => ({ after: [] as Promise<unknown>[], token: '' }))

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

/** Every page the frame fetches ahead on any of its pages, for an account with these exams. */
function fetchedAheadFor(exams: readonly ('dtz-b1' | 'lid')[]): string[] {
  const user = { accountStatus: 'active' as const, exams: [...exams] }
  const shown = ['/', ...pagesAhead(user, []), ...examsOf(user).map((exam) => `/exams/${exam}`)]
  return [...new Set(shown.flatMap((pathname) => pagesAhead(user, frameNavigation(user, pathname).tabs)))].filter(isFetchedAhead)
}

const everyPage = [...new Set([...fetchedAheadFor(['dtz-b1', 'lid']), ...fetchedAheadFor(['dtz-b1']), ...fetchedAheadFor(['lid']), ...fetchedAheadFor([])])].sort()

/** A page fetched ahead is rendered before anybody asks for it: it must not write (#221). */
describe.skipIf(!process.env.DATABASE_URL)('pages that are fetched ahead (real Postgres)', () => {
  let fixture: AheadFixture

  let learners = 0
  beforeAll(async () => {
    fixture = await aheadFixture('ahead221')
  }, 240_000)
  afterAll(() => fixture?.close())

  test('the frame’s list has the tabs and exam homes this guard is about', () => {
    expect(everyPage).toEqual(expect.arrayContaining(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/results', '/exams/dtz-b1/words', '/exams/lid', '/exams', '/', '/words', '/phrases', '/grammar']))
  })

  describe.each(['old', 'new'] as const)('in the %s design', (design) => {
    beforeAll(async () => {
      const on = design === 'new'
      await fixture.payload.updateGlobal({ slug: 'design-preview', data: { exam: on, frame: on, players: on }, overrideAccess: true })
    })

    // A learner of its own for each page: what one render hands in is overdue no longer for the next.
    beforeEach(async () => {
      learners += 1
      request.token = (await fixture.addLearner(`ahead-learner-${learners}`)).token
    }, 60_000)

    test.each(everyPage)('%s renders without writing anything', async (address) => {
      const recording = await recordWrites(fixture.payload)
      try {
        expect((await renderPage(address)).length).toBeGreaterThan(0)
        await Promise.all(request.after.splice(0))
        expect(recording.writes).toEqual([])
      } finally {
        recording.stop()
      }
    }, 60_000)
  })
})
