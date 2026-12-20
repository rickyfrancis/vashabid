import { afterEach, describe, expect, it, vi } from 'vitest'

import { accountMarker, NO_ACCOUNT } from './account-marker'

describe('the marker of an account', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is the same for the same account and differs for another', () => {
    vi.stubEnv('PAYLOAD_SECRET', 'secret-one')
    expect(accountMarker(7)).toBe(accountMarker(7))
    expect(accountMarker(7)).not.toBe(accountMarker(8))
    expect(accountMarker(7)).toMatch(/^[0-9a-f]{24}$/)
  })

  it('does not hold the account, and is another one with another secret', () => {
    vi.stubEnv('PAYLOAD_SECRET', 'secret-one')
    const first = accountMarker(1234567)
    expect(first).not.toContain('1234567')
    vi.stubEnv('PAYLOAD_SECRET', 'secret-two')
    expect(accountMarker(1234567)).not.toBe(first)
  })

  it('says that nobody is signed in', () => {
    expect(accountMarker(null)).toBe(NO_ACCOUNT)
    expect(NO_ACCOUNT).toBe('none')
  })
})
