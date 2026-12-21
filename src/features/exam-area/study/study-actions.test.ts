// @vitest-environment node
import { describe, expect, test, vi } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./study.server', () => ({
  practisePhraseService: async () => ({ practise: async () => 'due' }),
  studyMarkService: () => ({ setStudied: async () => 'studied' }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { practisePhrase, setStudied } from './study-actions'

describe('the study actions after the session ended (#195)', () => {
  test('answer signedOut, not a not-found page, for a request without a session', async () => {
    getSession.mockResolvedValue(null)
    expect(await setStudied('beispiel-heizung', true)).toBe('signedOut')
    expect(await practisePhrase('beispiel-heizung', 'beispiel-beschweren')).toBe('signedOut')
  })

  test('still give a not-found page to an account without the exam feature', async () => {
    getSession.mockResolvedValue({ profile: null, user: { accountStatus: 'active', features: [], id: 7, role: 'learner' } })
    await expect(setStudied('beispiel-heizung', true)).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    await expect(practisePhrase('a', 'b')).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })
})
