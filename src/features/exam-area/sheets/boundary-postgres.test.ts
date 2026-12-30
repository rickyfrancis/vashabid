// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/** Who is asking, and the Payload of this test. */
const now = vi.hoisted(() => {
  Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' })
  return { payload: null as unknown, refused: null as null | 'signed-out' | 'switched-off', user: null as null | { id: number } }
})
vi.mock('@/lib/payload/getPayload', () => ({ getPayloadClient: async () => now.payload }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/account-features/require-feature.server', () => ({
  examSession: async () => (now.refused ? { refused: now.refused, session: null } : { refused: null, session: { user: now.user } }),
  requireExam: async () => ({ user: now.user }),
}))
vi.mock('@/features/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
  redirect: ({ href, locale }: { href: string; locale: string }) => ({ to: `/${locale}${href}` }),
}))

/** The routes and actions of the answer sheet (#256): what the browser can ask, and what another learner gets. */
describe.skipIf(!process.env.DATABASE_URL)('answer sheet routes and actions (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('sheetroutes256'))
    now.payload = payload
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    const api = restApi(payload)
    learner = await api.account(`sheet-routes-${made}`, 'learner')
    other = await api.account(`sheet-routes-other-${made}`, 'learner')
    now.refused = null
    now.user = learner
  })

  const actions = () => import('./actions')
  const routes = () => import('./routes.server')
  const input = { entry: 'Musterbuch', name: 'Test 1', parts: ['hoeren-1'] }

  async function begin(): Promise<number> {
    const { startSheet } = await actions()
    const result = (await startSheet(input, 'bn')) as unknown as { to: string }
    expect(result.to).toMatch(/^\/bn\/exams\/dtz-b1\/practise\/sheets\/\d+$/)
    return Number(result.to.split('/').pop())
  }

  const request = (body: unknown, type = 'application/json') =>
    new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': type }, method: 'POST' })
  const said = async (response: Response) => ({ body: await response.json(), cache: response.headers.get('cache-control'), status: response.status })
  const mark = (answer: string) => ({ answer: { answer, filled: [], unsure: false }, at: Date.now() })

  test('the start action refuses what is wrong, field by field', async () => {
    const { startSheet } = await actions()
    expect(await startSheet({ ...input, parts: [] }, 'en')).toEqual({ errors: { parts: true }, kind: 'invalid' })
  })

  test('the start action gives the address of a video’s sheet, for the page to load it (#257)', async () => {
    const { startSheet } = await actions()
    const started = await startSheet({ entry: 'https://youtu.be/abcDEF12_-3', name: 'Hören 1', parts: ['hoeren-1'] }, 'en')
    expect(started).toEqual({ href: expect.stringMatching(/^\/en\/exams\/dtz-b1\/practise\/sheets\/\d+$/), kind: 'video' })
  })

  test('the title of a video is asked for the learner, sixty times an hour at most (#257)', async () => {
    const { videoTitleOf } = await actions()
    const ask = vi.fn(async () => Response.json({ title: 'Hören 3' }))
    vi.stubGlobal('fetch', ask)
    try {
      expect(await videoTitleOf('abcDEF12_-3')).toBe('Hören 3')
      expect(await videoTitleOf('no id')).toBeNull()
      for (let request = 1; request < 60; request++) await videoTitleOf('abcDEF12_-3')
      expect(ask).toHaveBeenCalledTimes(60)
      expect(await videoTitleOf('abcDEF12_-3')).toBeNull()
      expect(ask).toHaveBeenCalledTimes(60)
      // Each learner has an hour of their own.
      now.user = other
      expect(await videoTitleOf('abcDEF12_-3')).toBe('Hören 3')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('the town at a position is given to the learner, thirty times an hour at most, and nothing is written down (#257)', async () => {
    const { townAt } = await actions()
    const said = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level))
    expect(await townAt(52.48, 13.44)).toBe('Berlin')
    expect(await townAt(54.6, 6.2)).toBeNull()
    expect(await townAt('52.48' as unknown as number, null as unknown as number)).toBeNull()
    for (let request = 3; request < 30; request++) await townAt(52.48, 13.44)
    expect(await townAt(52.48, 13.44)).toBeNull()
    for (const spy of said) expect(spy).not.toHaveBeenCalled()
  })

  test('marks are saved, the sheet is handed in, checked and finished through the routes', async () => {
    const { answerSheetCheck, answerSheetMarks } = await routes()
    const id = await begin()
    expect(await said(await answerSheetMarks(request({ answers: { 1: mark('a') } }), String(id)))).toMatchObject({ body: { answers: { 1: { answer: 'a' } }, kind: 'open', msLeft: null }, cache: 'private, no-store', status: 200 })
    expect((await said(await answerSheetCheck(request({ answers: {} }), String(id)))).body).toEqual({ kind: 'finished' })
    expect((await said(await answerSheetMarks(request({ answers: { 2: mark('b') }, end: true }), String(id)))).body).toEqual({ kind: 'result', result: { state: 'checking' } })
    expect((await said(await answerSheetMarks(request({ answers: { 3: mark('c') } }), String(id)))).body).toEqual({ kind: 'finished' })
    expect((await said(await answerSheetCheck(request({ answers: { 1: { answer: { right: null, wrong: false }, at: Date.now() } } }), String(id)))).body).toMatchObject({ kind: 'open' })
    // A page that has not asked about what is open now showed something else: the check goes on.
    expect((await said(await answerSheetCheck(request({ answers: {}, end: true }), String(id)))).body).toEqual({ kind: 'result', result: { state: 'checking' } })
    expect((await said(await answerSheetCheck(request({ answers: {}, asked: [1, 2], end: true }), String(id)))).body).toEqual({ kind: 'result', result: { state: 'finished' } })
  })

  test('the actions sign, choose a look, correct and throw away', async () => {
    const { correctSheet, discardSheet, setSheetLook, signSheet } = await actions()
    const id = await begin()
    expect(await signSheet(id)).toBe(true)
    expect(await setSheetLook(id, 'grey')).toBe(true)
    expect(await correctSheet(id, {})).toBe(false)
    expect(await discardSheet(id)).toBe(true)
    expect(await discardSheet(id)).toBe(false)
  })

  test('the actions keep a reason and leave a sheet out, for its learner alone, and Results and Today are shown anew (#259)', async () => {
    const { setSheetLeftOut, setSheetReason } = await actions()
    const { answerSheetCheck, answerSheetMarks } = await routes()
    const { revalidatePath } = await import('next/cache')
    const id = await begin()
    await answerSheetMarks(request({ answers: { 1: mark('a') }, end: true }), String(id))
    await answerSheetCheck(request({ answers: {}, asked: [1], end: true }), String(id))
    vi.mocked(revalidatePath).mockClear()

    now.user = other
    expect(await setSheetReason(id, 2, 'trap')).toBe(false)
    expect(await setSheetLeftOut(id, true)).toBe(false)
    expect(revalidatePath).not.toHaveBeenCalled()

    now.user = learner
    expect(await setSheetReason(id, 2, 'trap')).toBe(true)
    expect(await setSheetLeftOut(id, true)).toBe(true)
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/(frontend)/[locale]/exams/dtz-b1/results', 'page'],
      ['/(frontend)/[locale]/exams/dtz-b1/(overview)', 'page'],
    ])
    const { sheetServiceFor } = await import('./service')
    expect(await sheetServiceFor(learner).view(id)).toMatchObject({ leftOut: true, reasons: { 2: 'trap' } })
  })

  test('nothing but JSON of this site is taken', async () => {
    const { answerSheetCheck, answerSheetMarks } = await routes()
    const id = String(await begin())
    for (const route of [answerSheetMarks, answerSheetCheck]) {
      expect((await route(request('answers=1', 'application/x-www-form-urlencoded'), id)).status).toBe(415)
      expect((await route(request('not json'), id)).status).toBe(400)
      expect((await route(request(JSON.stringify({ answers: 'x'.repeat(100_000) })), id)).status).toBe(413)
    }
  })

  test('another learner finds no sheet and no test, on any route or action', async () => {
    const { answerSheetCheck, answerSheetMarks } = await routes()
    const { correctSheet, discardSheet, setSheetLook, signSheet, startSheet } = await actions()
    const id = await begin()
    const { sheetServiceFor } = await import('./service')
    const test = (await sheetServiceFor(learner).view(id))!.test.id

    now.user = other
    for (const route of [answerSheetMarks, answerSheetCheck]) {
      for (const end of [false, true]) {
        expect(await said(await route(request({ answers: { 1: mark('a') }, end }), String(id)))).toMatchObject({ body: { kind: 'gone' }, status: 404 })
      }
    }
    expect(await signSheet(id)).toBe(false)
    expect(await setSheetLook(id, 'grey')).toBe(false)
    expect(await correctSheet(id, {})).toBe(false)
    expect(await discardSheet(id)).toBe(false)
    expect(await startSheet({ parts: ['hoeren-1'], test }, 'en')).toEqual({ kind: 'gone' })
    expect(await sheetServiceFor(other).view(id)).toBeNull()

    now.user = learner
    expect(await sheetServiceFor(learner).view(id)).toMatchObject({ look: 'teal', marks: { answers: {} }, signedAt: null, state: 'answering' })
  })

  test('somebody who may not be here is told why, and nothing is kept', async () => {
    const { answerSheetMarks } = await routes()
    const id = String(await begin())
    now.refused = 'signed-out'
    expect(await said(await answerSheetMarks(request({ answers: { 1: mark('a') } }), id))).toMatchObject({ body: { kind: 'signed-out' }, status: 404 })
  })
})
