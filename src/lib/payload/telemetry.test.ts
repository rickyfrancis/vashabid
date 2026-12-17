import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Payload } from 'payload'
import { afterEach, describe, expect, test, vi } from 'vitest'

import config from '@payload-config'

/** The two moments at which the installed Payload reports to its maker. It exports neither function. */
const events = (name: string) =>
  import(/* @vite-ignore */ pathToFileURL(join(process.cwd(), 'node_modules/payload/dist/utilities/telemetry/events', name)).href)

describe('usage reports to the maker of Payload', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('are off: nothing is sent at start or when somebody opens the admin area', async () => {
    const fetch = vi.fn(async () => new Response())
    vi.stubGlobal('fetch', fetch)
    const payload = { config: await config, db: {}, logger: console, secret: 'secret' } as unknown as Payload

    const { serverInit } = await events('serverInit.js')
    const { adminInit } = await events('adminInit.js')
    serverInit(payload)
    adminInit({ headers: new Headers({ host: 'example.com' }), payload, user: { id: 1 } })
    // Both send without being waited for.
    await new Promise((resolve) => setTimeout(resolve, 500))

    expect(fetch).not.toHaveBeenCalled()
    expect(payload.config.telemetry).toBe(false)
  })
})
