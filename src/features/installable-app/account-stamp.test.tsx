// @vitest-environment node
import { SignJWT } from 'jose'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { sessionEndsAt } from './account-marker'
import { AccountStamp } from './account-stamp'
import { startWorker } from './test-support/worker-harness'

const filedUnder = async (marker: string, until: number) => {
  const html = `<html><head>${renderToStaticMarkup(<AccountStamp marker={marker} until={until} />)}</head><body>page</body></html>`
  const worker = startWorker(() => new Response(html, { headers: { 'content-type': 'text/html' } }))
  await worker.lifecycle('install')
  await worker.fetchOf('/en/words')
  return [...worker.caches.stores.keys()].filter((name) => name.startsWith('vashabid-pages-'))
}

describe('who a page was rendered for (#169)', () => {
  it('is what the worker reads to file it', async () => {
    expect(await filedUnder('0a1b2c', Date.UTC(2028, 0, 1))).toEqual(['vashabid-pages-0a1b2c'])
    expect(await filedUnder('none', 0)).toEqual([])
  })

  it('lasts as long as the session token does', async () => {
    const token = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(1_900_000_000).sign(new TextEncoder().encode('k'.repeat(32)))

    expect(sessionEndsAt(token)).toBe(1_900_000_000_000)
    expect(sessionEndsAt(undefined)).toBe(0)
    expect(sessionEndsAt('not a token')).toBe(0)
  })
})
