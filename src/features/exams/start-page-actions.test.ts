// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { getSession, revalidatePath, update } = vi.hoisted(() => ({ getSession: vi.fn(), revalidatePath: vi.fn(), update: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/lib/payload/getPayload', () => ({ getPayloadClient: async () => ({ update }) }))

import { saveStartPage } from './start-page-actions'

const user = { accountStatus: 'active', exams: ['dtz-b1'], features: [], id: 7, role: 'learner' }

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
})

describe('choosing a start page (#213)', () => {
  test.each(['home', 'dtz-b1'])('keeps %s on the learner’s own account, under their own access', async (chosen) => {
    expect(await saveStartPage(chosen)).toBe(true)

    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ collection: 'users', data: { startPage: chosen }, id: 7, overrideAccess: false }))
    // The logo and the home links of every page follow it.
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  test.each([
    ['an exam the account may not use', 'lid'],
    ['anything that is no start page', '/elsewhere'],
    ['nothing', undefined],
  ])('refuses %s', async (_what, chosen) => {
    expect(await saveStartPage(chosen as string)).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  test('refuses a visitor', async () => {
    getSession.mockResolvedValue(null)

    expect(await saveStartPage('home')).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  test('says when it could not be saved, and logs the kind of the failure alone', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    update.mockRejectedValue(new Error('duplicate key learner@example.com'))

    expect(await saveStartPage('home')).toBe(false)
    expect(JSON.stringify(log.mock.calls)).not.toContain('example.com')
  })
})
