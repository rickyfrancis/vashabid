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
const PAGES = 'app/(frontend)/[locale]/exams/dtz-b1'
const LID_PAGES = 'app/(frontend)/[locale]/exams/lid'
const FEATURE = 'src/features/exam-area'

const filesIn = (folder: string) => readdirSync(folder, { recursive: true }).map((file) => path.join(folder, String(file)))
const pageFiles = [...filesIn(PAGES), ...filesIn(LID_PAGES)]
const routeFiles = pageFiles.filter((file) => /\/(?:page|route)\.tsx?$/.test(file))
/** The layouts that gate a folder before its loading state begins the answer (#166). */
const layoutFiles = pageFiles.filter((file) => /\/layout\.tsx$/.test(file))
const actionFiles = filesIn(FEATURE).filter((file) => /\.tsx?$/.test(file) && /^\s*['"]use server['"]/m.test(readFileSync(file, 'utf8')) && !file.includes('.test.'))

const load = (file: string) => import(/* @vite-ignore */ path.resolve(file)) as Promise<Record<string, unknown>>
const props = () => ({ children: null, params: Promise.resolve({ attempt: '1', form: '1', key: 'a', locale: 'en', mock: '1', task: '1', topic: 'a' }), searchParams: Promise.resolve({}) })

async function isNotFound(work: () => unknown): Promise<boolean> {
  try {
    const answer = await work()
    return answer instanceof Response && answer.status === 404
  } catch (error) {
    if ((error as { digest?: string }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404') return true
    throw error
  }
}

const user = { accountStatus: 'active', exams: [], features: ['ai'], id: 7, role: 'admin', uiLocale: 'en' }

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
      const request = new Request('http://localhost/en/exams/dtz-b1', { method: /^[A-Z]+$/.test(name) ? name : 'GET' })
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

/** Which exam a page, a route, a layout or an action belongs to (#213): "Leben in Deutschland" by its folder, else DTZ B1. */
const isLid = (file: string) => file.includes('/lid/')

describe.each([
  ['dtz-b1', 'lid', isLid],
  ['lid', 'dtz-b1', (file: string) => !isLid(file)],
] as const)('for an account with only %s', (granted, _other, isOfOther) => {
  const session = { profile: null, user: { ...user, exams: [granted], features: ['ai', 'exam'] } }
  const files = [...routeFiles, ...layoutFiles].filter(isOfOther)

  test('there is something of the other exam to refuse', () => {
    expect(files.length).toBeGreaterThanOrEqual(3)
    expect(actionFiles.filter(isOfOther).length).toBeGreaterThanOrEqual(1)
  })

  test.each(files)('%s of the other exam is not found', async (file) => {
    getSession.mockResolvedValue(session)
    // Nobody here has sent a voice sample, which alone would open that page without the exam.
    keptSamples.mockResolvedValue([])
    const loaded = await load(file)
    for (const name of ['default', 'generateMetadata', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((each) => each in loaded)) {
      const request = new Request('http://localhost/en/exams/dtz-b1', { method: /^[A-Z]+$/.test(name) ? name : 'GET' })
      const call = loaded[name] as (...args: unknown[]) => unknown
      expect(await isNotFound(() => (/^[A-Z]+$/.test(name) ? call(request, props()) : call(props()))), name).toBe(true)
    }
  }, 30_000)

  test.each(actionFiles.filter(isOfOther))('no action of %s of the other exam does anything', async (file) => {
    getSession.mockResolvedValue(session)
    for (const [name, action] of Object.entries(await load(file)).filter(([, value]) => typeof value === 'function')) {
      expect(await isNotFound(() => (action as (...args: unknown[]) => unknown)(1, new FormData())), name).toBe(true)
    }
  })
})
