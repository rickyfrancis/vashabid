// @vitest-environment node
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { describe, expect, test } from 'vitest'

import { config } from '../../../proxy'

/** Which requests come through the proxy at all, by the matcher of Next.js itself: the rest never hears of "members only" (#130). */
const asked = (url: string, headers: Record<string, string> = {}) => unstable_doesMiddlewareMatch({ config, headers, url })

const bodies = {
  chunked: { 'transfer-encoding': 'chunked' },
  large: { 'content-length': '10000000' },
  'without a body': {},
}

describe.each(Object.entries(bodies))('a request that is %s', (_body, headers) => {
  test.each(['/', '/en', '/en/words', '/admin', '/admin/login', '/api', '/apis', '/favicon.ico'])('is asked for: %s', (url) => {
    expect(asked(url, headers)).toBe(true)
  })
})

test('only the API, which checks for itself, takes a body past the proxy', () => {
  expect(asked('/api/words')).toBe(true)
  expect([asked('/api/media', bodies.chunked), asked('/api/media', bodies.large)]).toEqual([false, false])
})
