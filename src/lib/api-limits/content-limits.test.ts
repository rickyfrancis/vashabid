import type { Endpoint, PayloadRequest, SanitizedConfig } from 'payload'
import { describe, expect, it } from 'vitest'

import { withContentLimits } from './content-limits'

// What an endpoint is given, for the parts of a request no collection here answers differently: joins, and data sent
// along with a read. The rest is tested on a real Postgres.

/** What the endpoint of this method sees of a request. */
async function seen(method: Endpoint['method'], request: Partial<PayloadRequest>) {
  let received: Partial<PayloadRequest> = {}
  const endpoint: Endpoint = {
    handler: (req) => {
      received = req
      return Response.json({})
    },
    method,
    path: '/',
  }
  const config = { collections: [{ endpoints: [endpoint] }], endpoints: [], globals: [{ endpoints: false }] }
  const limited = withContentLimits(config as unknown as SanitizedConfig)
  const [{ handler }] = limited.collections[0].endpoints as Endpoint[]
  await handler({ searchParams: new URLSearchParams(), ...request } as PayloadRequest)
  return received
}

describe('the documents a join lists inside a document', () => {
  it.each(['0', '101', '-1', '1e9', 'all', ['0']])('are at most 100 when limit is %j', async (limit) => {
    const { query } = await seen('get', { query: { joins: { 'related.words': { limit, sort: 'lemma' } } } })

    expect(query).toEqual({ joins: { 'related.words': { limit: 100, sort: 'lemma' } } })
  })

  it('are as many as asked for up to 100, and as many as the field says without a limit', async () => {
    const joins = { examples: { limit: '25' }, phrases: { page: '2' }, scenarios: 'false' }

    expect((await seen('get', { query: { joins } })).query).toEqual({ joins })
  })

  it('are at most 100 when a POST in place of a GET asks in its JSON', async () => {
    const { data } = await seen('get', { data: { joins: { words: { limit: 0 } } } })

    expect(data).toEqual({ joins: { words: { limit: 100 } } })
  })
})

describe('a document sent along with a read', () => {
  // Payload would answer with it in place of the stored one, and load every document it names.
  it('is left out, however it is sent', async () => {
    const sent = { relatedWords: [1, 2, 3] }
    const inQuery = await seen('get', {
      query: { data: JSON.stringify(sent), draft: 'true' },
      searchParams: new URLSearchParams({ data: JSON.stringify(sent), draft: 'true' }),
    })
    const inJson = await seen('get', { data: { data: sent, draft: 'true' } })

    expect(inQuery.query).toEqual({ draft: 'true' })
    expect(inQuery.searchParams?.toString()).toBe('draft=true')
    expect(inJson.data).toEqual({ draft: 'true' })
  })
})
