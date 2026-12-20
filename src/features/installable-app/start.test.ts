// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getSession, landingPage } = vi.hoisted(() => ({ getSession: vi.fn(), landingPage: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/features/exam-area/landing.server', () => ({ landingPage }))

import { GET } from '../../../app/start/route'

const start = (headers: Record<string, string> = {}) => GET(new Request('http://app.test/start', { headers }))

beforeEach(() => {
  getSession.mockResolvedValue({ user: { id: 7 } })
  landingPage.mockImplementation(async (user: unknown, locale: string) => (user ? `/${locale}/exam` : `/${locale}`))
})

describe('where the installed app starts (#169)', () => {
  it('leads to the home of the account, in the language it last used', async () => {
    const answer = await start({ cookie: 'NEXT_LOCALE=bn', 'accept-language': 'en' })

    expect(answer.status).toBe(302)
    expect(answer.headers.get('location')).toBe('/bn/exam')
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(landingPage).toHaveBeenCalledWith({ id: 7 }, 'bn')
  })

  it('takes the language of the browser without the cookie, and leads a visitor to the home page', async () => {
    getSession.mockResolvedValue(null)

    expect((await start({ 'accept-language': 'bn-BD,bn;q=0.9,en;q=0.8' })).headers.get('location')).toBe('/bn')
    expect((await start({ cookie: 'NEXT_LOCALE=xx', 'accept-language': 'de' })).headers.get('location')).toBe('/en')
  })
})
