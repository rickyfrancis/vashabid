// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findGlobal, cacheCalls } = vi.hoisted(() => ({ findGlobal: vi.fn(), cacheCalls: [] as Array<{ keys: string[]; options: { revalidate?: number; tags?: string[] } }> }))

// Like the real one in the one way that matters here: a resolved value is kept, a rejection is not.
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[], options: { revalidate?: number; tags?: string[] }) => {
    cacheCalls.push({ keys, options })
    let kept: { value: unknown } | null = null
    return async () => {
      if (!kept) kept = { value: await fn() }
      return kept.value
    }
  },
}))
vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/features/auth/session.server', () => ({ getSession: async () => null }))
vi.mock('@/lib/payload', () => ({ getPayloadClient: async () => ({ findGlobal }) }))
vi.mock('server-only', () => ({}))

beforeEach(() => {
  findGlobal.mockReset()
  vi.resetModules()
})

describe('the preview switches on the server', () => {
  it('are read through the cache under the tag the global’s save forgets', async () => {
    await import('./rollout.server')
    expect(cacheCalls.at(-1)?.options.tags).toEqual(['design-preview'])
    expect(cacheCalls.at(-1)?.options.revalidate).toBeGreaterThan(0)
  })

  it('do not keep a failed read: that request has nothing switched on, the next one reads again', async () => {
    findGlobal.mockRejectedValueOnce(new Error('database not there'))
    findGlobal.mockResolvedValue({ exam: true })
    const { newDesign } = await import('./rollout.server')
    expect(await newDesign('exam', null)).toBe(false)
    expect(await newDesign('exam', null)).toBe(true)
    expect(findGlobal).toHaveBeenCalledTimes(2)
  })

  it('keep a good read', async () => {
    findGlobal.mockResolvedValue({ exam: true })
    const { newDesign } = await import('./rollout.server')
    await newDesign('exam', null)
    await newDesign('exam', null)
    expect(findGlobal).toHaveBeenCalledTimes(1)
  })
})
