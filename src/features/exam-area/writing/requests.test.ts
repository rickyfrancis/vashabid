import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { readWriting, saveLetter, whyRefused } from './requests'

const sent = { id: 3, base: 'r0', letter: { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text: 'x' }, revision: 'r1' }
const fetching = vi.fn<typeof fetch>()
const problem = (work: Promise<unknown>) => work.then(() => 'none', (error: unknown) => whyRefused(error) ?? 'failed')

beforeEach(() => {
  vi.stubGlobal('fetch', fetching.mockReset())
  window.history.replaceState(null, '', '/bn/exams/dtz-b1/practise/writing/9')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('asks in the language of the page', async () => {
  fetching.mockResolvedValue(Response.json({ kind: 'saved' }))
  expect(await saveLetter(5, sent)).toEqual({ kind: 'saved' })
  const [url, init] = fetching.mock.calls[0]
  expect(url).toBe('/bn/exams/dtz-b1/practise/writing/requests')
  expect(JSON.parse(String(init!.body))).toEqual({ account: 5, sent, what: 'save' })
})

test('breaks off a request that hangs after ten seconds', async () => {
  vi.useFakeTimers()
  fetching.mockImplementation((_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))))
  const end = vi.fn()
  void problem(saveLetter(5, sent)).then(end)
  await vi.advanceTimersByTimeAsync(9_000)
  expect(end).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1_500)
  expect(end).toHaveBeenCalledWith('failed')
})

test.each([
  ['signed-out', () => Response.json({ refused: 'signed-out' }, { status: 404 })],
  ['other-account', () => Response.json({ refused: 'other-account' }, { status: 404 })],
  ['switched-off', () => Response.json({ refused: 'switched-off' }, { status: 404 })],
  // A site for members only sends everybody else to the sign-in page.
  ['signed-out', () => Object.defineProperty(new Response(), 'type', { value: 'opaqueredirect' })],
  ['failed', () => Response.json({}, { status: 400 })],
  ['failed', () => new Response('<html>', { status: 500 })],
])('knows why it was refused: %s', async (why, response) => {
  fetching.mockResolvedValue(response())
  expect(await problem(readWriting(5, 9))).toBe(why)
})
