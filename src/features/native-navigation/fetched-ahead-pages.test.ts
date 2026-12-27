// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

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

/** The kinds of account whose tabs differ; an account with the DTZ alone has no page the one with both has not. */
const kinds = [
  { exams: ['dtz-b1', 'lid'] as const, kind: 'both exams' },
  { exams: ['lid'] as const, kind: '"Leben in Deutschland" alone' },
  { exams: [] as const, kind: 'no exam' },
]
const everyPage = kinds.flatMap(({ exams, kind }) => fetchedAheadFor(exams).sort().map((address) => ({ address, exams: [...exams], kind })))
const addresses = [...new Set([...everyPage.map(({ address }) => address), ...fetchedAheadFor(['dtz-b1'])])]

/** A page fetched ahead is rendered before anybody asks for it: it must not write (#221). */
describe.skipIf(!process.env.DATABASE_URL)('pages that are fetched ahead (real Postgres)', () => {
  let fixture: AheadFixture

  let learners = 0
  beforeAll(async () => {
    fixture = await aheadFixture('ahead221')
  }, 240_000)
  afterAll(() => fixture?.close())

  test('no page of an account with the DTZ alone is left out', () => {
    expect(addresses.sort()).toEqual([...new Set(everyPage.map(({ address }) => address))].sort())
  })

  test('the frame’s list has the tabs and exam homes this guard is about', () => {
    expect(everyPage.map(({ address }) => address)).toEqual(expect.arrayContaining(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/results', '/exams/dtz-b1/words', '/exams/lid', '/exams', '/', '/words', '/phrases', '/grammar']))
  })

  describe.each(['old', 'new'] as const)('in the %s design', (design) => {
    beforeAll(async () => {
      const on = design === 'new'
      await fixture.payload.updateGlobal({ slug: 'design-preview', data: { exam: on, frame: on, players: on }, overrideAccess: true })
    })

    test.each(everyPage)('$address renders without writing anything, for an account with $kind', async ({ address, exams }) => {
      // A learner of its own for each page: what one render hands in is overdue no longer for the next.
      learners += 1
      request.token = (await fixture.addLearner(`ahead-learner-${learners}`, exams)).token
      const recording = await recordWrites(fixture.payload)
      try {
        expect((await renderPage(address)).length).toBeGreaterThan(0)
        await Promise.all(request.after.splice(0))
        expect(recording.writes).toEqual([])
      } finally {
        recording.stop()
      }
    }, 90_000)
  })
})
