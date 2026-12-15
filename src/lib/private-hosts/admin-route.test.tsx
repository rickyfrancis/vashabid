import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The admin's own route files, on their own: what they do when a request gets past `proxy.ts`. Payload's views and
// Next.js's request are stood in for; the tests in the browser run both for real.
const request = vi.hoisted(() => ({ headers: new Headers() }))
const payload = vi.hoisted(() => ({
  generatePageMetadata: vi.fn(async () => ({ title: 'Dashboard' })),
  handleServerFunctions: vi.fn(async () => 'done'),
  RootLayout: vi.fn(() => null),
  RootPage: vi.fn(() => 'the admin'),
}))

vi.mock('next/headers', () => ({ headers: async () => request.headers }))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('@payloadcms/next/css', () => ({}))
vi.mock('@payloadcms/next/layouts', () => payload)
vi.mock('@payloadcms/next/views', () => payload)
vi.mock('../../../app/(payload)/admin/importMap', () => ({ importMap: {} }))
vi.mock('../../../app/(payload)/admin/importMap.js', () => ({ importMap: {} }))

const { default: Layout } = await import('../../../app/(payload)/layout')
const { default: Page, generateMetadata } = await import('../../../app/(payload)/admin/[[...segments]]/page')

const args = { params: Promise.resolve({ segments: ['login'] }), searchParams: Promise.resolve({}) }

/** What the layout hands Payload for its server actions. */
async function serverFunction() {
  const layout = await Layout({ children: null })
  return layout.props.serverFunction as (args: { args: object; name: string }) => Promise<unknown>
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('PRIVATE_HOSTS', 'admin.example.com')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the admin area, when a request gets past the proxy', () => {
  it('is served on a private host', async () => {
    request.headers = new Headers({ host: 'admin.example.com' })

    await expect(Page(args)).resolves.toBe('the admin')
    await expect(generateMetadata(args)).resolves.toEqual({ title: 'Dashboard' })
    await expect((await serverFunction())({ args: {}, name: 'slugify' })).resolves.toBe('done')
  })

  it('is not found on a public host', async () => {
    request.headers = new Headers({ host: 'admin.example.com' })
    const action = await serverFunction()
    request.headers = new Headers({ host: 'www.example.com' })

    for (const ask of [
      () => Page(args),
      () => generateMetadata(args),
      () => Layout({ children: null }),
      () => action({ args: {}, name: 'slugify' }),
    ]) {
      await expect(Promise.resolve().then(ask)).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    }
    expect(payload.RootPage).not.toHaveBeenCalled()
    expect(payload.handleServerFunctions).not.toHaveBeenCalled()
  })
})
