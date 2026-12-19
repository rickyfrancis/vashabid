// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }), headers: async () => new Headers() }))
vi.mock('@/features/auth/session.server', () => ({ getSession: async () => null }))
vi.mock('./preferences.server', () => ({ getDesignPreferences: async () => ({ mode: 'system', textSize: 'normal', theme: 'coded' }) }))

import { saveDesignChoice } from './actions'

describe('saveDesignChoice', () => {
  it.each([null, undefined, 'native', 7])('refuses %j with an error of its own', async (change) => {
    await expect(saveDesignChoice(change as never)).rejects.toThrow('Not a choice of the look')
  })
})
