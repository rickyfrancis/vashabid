// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerSheet } from './sheet-route'

const { getSession, service, writingServiceFor } = vi.hoisted(() => {
  const service = { sheet: vi.fn() }
  return { getSession: vi.fn(), service, writingServiceFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('../service', () => ({ writingServiceFor }))

const user = { accountStatus: 'active', features: ['exam'], id: 7, role: 'learner', uiLocale: 'en' }
const sheet = { grade: null, task: { points: ['A', 'B', 'C', 'D'], situation: 'Schreiben Sie an Frau Lorenz.' }, text: 'Liebe Frau Lorenz,' }
const open = (query = '', letter = '4', locale = 'en') => answerSheet(new Request(`http://localhost/${locale}/exam/practise/writing/sheet/${letter}${query}`), { letter, locale })

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
  service.sheet.mockResolvedValue(sheet)
})

test('is a page of its own for the learner, privately', async () => {
  const page = await open()
  expect([page.status, page.headers.get('content-type'), page.headers.get('cache-control')]).toEqual([200, 'text/html; charset=utf-8', 'private, no-store'])
  const html = await page.text()
  expect(html).toContain('Schreiben Sie an Frau Lorenz.')
  expect(html).toContain('<html lang="en">')
  expect(service.sheet).toHaveBeenCalledWith(4)
})

test('has a name and the grade only when the learner asked for them', async () => {
  expect(await (await open()).text()).not.toContain('Written by')
  expect(await (await open('?name=Ada&grade=yes')).text()).toContain('Written by: Ada')
  // A name is a short line, nothing more.
  expect(await (await open(`?name=${'x'.repeat(81)}`)).text()).not.toContain('Written by')
})

test('is in Bangla for a page in Bangla', async () => {
  expect(await (await open('', '4', 'bn')).text()).toContain('মূল্যায়নের জন্য একটি চিঠি')
})

test('is nobody else’s, and there is none for a letter being written', async () => {
  service.sheet.mockResolvedValue(null)
  expect((await open()).status).toBe(404)
  expect((await open('', 'x')).status).toBe(404)
  getSession.mockResolvedValue({ profile: null, user: { ...user, features: [] } })
  expect((await open()).status).toBe(404)
  getSession.mockResolvedValue(null)
  expect((await open()).status).toBe(404)
})
