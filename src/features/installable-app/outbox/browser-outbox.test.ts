import { afterEach, describe, expect, it, vi } from 'vitest'

import { sendRecordingItem } from './browser-outbox'

const item = { account: 'a1marker', attempts: 0, createdAt: 0, id: '1', kind: 'recording' as const, nextAt: 0, payload: { answer: 3, blob: new Blob(['abc']), index: 0, kind: 'step', locale: 'en', seconds: 2, take: 't' }, task: 't' }

afterEach(() => void vi.unstubAllGlobals())

describe('sending a recording that waited (#169)', () => {
  it('names the account it waited for, and tries again when the session is another account', async () => {
    const fetched = vi.fn(async () => Response.json({ kind: 'refused', reason: 'other-account' }, { status: 409 }))
    vi.stubGlobal('fetch', fetched)

    expect(await sendRecordingItem(item)).toBe('other-account')
    expect((fetched.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'x-vb-account': 'a1marker' })
  })
})
