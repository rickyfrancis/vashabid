// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))

import { GET } from '../../../app/start/route'

const start = (headers: Record<string, string> = {}) => GET(new Request('http://app.test/start', { headers }))

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, startPage: 'dtz-b1' }

beforeEach(() => void getSession.mockResolvedValue({ user }))

describe('where the installed app starts (#169)', () => {
  it.each([
    ['the DTZ', user, '/bn/exams/dtz-b1'],
    ['"Leben in Deutschland"', { ...user, startPage: 'lid' }, '/bn/exams/lid'],
    ['the regular home', { ...user, startPage: 'home' }, '/bn'],
    ['the home once the exam is taken away (#213)', { ...user, exams: ['lid'] }, '/bn'],
  ])('leads to the start page of the account, %s, in the language it last used', async (_what, account, arrives) => {
    getSession.mockResolvedValue({ user: account })

    const answer = await start({ cookie: 'NEXT_LOCALE=bn', 'accept-language': 'en' })

    expect(answer.status).toBe(302)
    expect(answer.headers.get('location')).toBe(arrives)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
  })

  it('takes the language of the browser without the cookie, and leads a visitor to the home page', async () => {
    getSession.mockResolvedValue(null)

    expect((await start({ 'accept-language': 'bn-BD,bn;q=0.9,en;q=0.8' })).headers.get('location')).toBe('/bn')
    expect((await start({ cookie: 'NEXT_LOCALE=xx', 'accept-language': 'de' })).headers.get('location')).toBe('/en')
  })
})
