// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, test, vi } from 'vitest'

const { getSession, keptSamples } = vi.hoisted(() => ({ getSession: vi.fn(), keptSamples: vi.fn(async (): Promise<object[]> => []) }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
// The one thing that is looked up before: an account that lost the feature can still delete the recordings it sent (#133).
vi.mock('@/features/voice-samples/create-service', () => ({ voiceSampleService: () => ({ list: keptSamples }) }))
// Nothing is read for somebody who may not be here, so nothing can leak either.
vi.mock('@/lib/payload/getPayload', () => ({
  getPayloadClient: async () => {
    throw new Error('asked the database before the exam feature')
  },
}))

/**
 * Who gets to the exam area (#136). The lists come from the files: a page, a route or an action that somebody adds
 * without asking for the feature fails here, without anybody thinking of it.
 */
const PAGES = 'app/(frontend)/[locale]/exam'
const FEATURE = 'src/features/exam-area'

const filesIn = (folder: string) => readdirSync(folder, { recursive: true }).map((file) => path.join(folder, String(file)))
const routeFiles = filesIn(PAGES).filter((file) => /\/(?:page|route)\.tsx?$/.test(file))
const actionFiles = filesIn(FEATURE).filter((file) => /\.tsx?$/.test(file) && /^\s*['"]use server['"]/m.test(readFileSync(file, 'utf8')) && !file.includes('.test.'))

const load = (file: string) => import(/* @vite-ignore */ path.resolve(file)) as Promise<Record<string, unknown>>
const props = () => ({ params: Promise.resolve({ locale: 'en', task: '1' }), searchParams: Promise.resolve({}) })

async function isNotFound(work: () => unknown): Promise<boolean> {
  try {
    const answer = await work()
    return answer instanceof Response && answer.status === 404
  } catch (error) {
    if ((error as { digest?: string }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404') return true
    throw error
  }
}

const user = { accountStatus: 'active', features: ['ai'], id: 7, role: 'admin', uiLocale: 'en' }

describe.each([
  ['a visitor', null],
  ['an account without the feature, an admin too', { profile: null, user }],
])('for %s', (_who, session) => {
  test('the lists are not empty', () => {
    expect(routeFiles.length).toBeGreaterThanOrEqual(3)
  })

  test.each(routeFiles)('%s is not found, and its title is not told', async (file) => {
    getSession.mockResolvedValue(session)
    const loaded = await load(file)
    const asked = ['default', 'generateMetadata', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((name) => name in loaded)
    expect(asked.length).toBeGreaterThan(0)
    if (file.endsWith('page.tsx')) expect(asked).toContain('generateMetadata')
    expect(loaded.metadata).toBeUndefined()

    for (const name of asked) {
      const request = new Request('http://localhost/en/exam', { method: /^[A-Z]+$/.test(name) ? name : 'GET' })
      const call = loaded[name] as (...args: unknown[]) => unknown
      expect(await isNotFound(() => (/^[A-Z]+$/.test(name) ? call(request, props()) : call(props()))), name).toBe(true)
    }
    // The first one loads most of the site.
  }, 30_000)

  test.each(actionFiles)('no action of %s does anything', async (file) => {
    getSession.mockResolvedValue(session)
    const actions = Object.entries(await load(file)).filter(([, value]) => typeof value === 'function')
    expect(actions.length).toBeGreaterThan(0)
    for (const [name, action] of actions) {
      // The study actions answer a request without a session with `signedOut`, never with data (#195, `study-actions.test.ts`).
      if (!session && file.endsWith('study/study-actions.ts')) {
        expect(await (action as (...args: unknown[]) => unknown)('x', 'y'), name).toBe('signedOut')
        continue
      }
      expect(await isNotFound(() => (action as (...args: unknown[]) => unknown)(1, new FormData())), name).toBe(true)
    }
  })
})

test('only the page of the voice samples opens without the feature, and only while there are some to delete', async () => {
  getSession.mockResolvedValue({ profile: null, user })
  keptSamples.mockResolvedValue([{ id: 1 }])
  const open: string[] = []
  for (const file of routeFiles.filter((each) => each.endsWith('page.tsx'))) {
    const { default: page } = (await load(file)) as { default: (props: unknown) => unknown }
    if (!(await isNotFound(() => page(props())))) open.push(file)
  }
  expect(open).toEqual([`${PAGES}/voice-samples/page.tsx`])
})
