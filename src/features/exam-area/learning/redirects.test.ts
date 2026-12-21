// @vitest-environment node
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import { describe, expect, test } from 'vitest'

import { oldStudyRedirects } from './redirects'

/** The study pages moved under Practise's Learning tab (#206). */
describe('the old addresses of the study pages', () => {
  const moved = async (path: string) => {
    const response = await unstable_getResponseFromNextConfig({
      nextConfig: { redirects: async () => oldStudyRedirects },
      url: `https://example.com${path}`,
    })
    const location = response.headers.get('location')
    if (!location) return `${response.status}`
    const { pathname, search } = new URL(location)
    return `${response.status} ${pathname}${search}`
  }

  test.each([
    ['/en/exam/practise/writing/study', '308 /en/exam/practise/learning/writing'],
    ['/bn/exam/practise/writing/study/how', '308 /bn/exam/practise/learning/writing/how'],
    ['/en/exam/practise/writing/study/beispiel-heizung', '308 /en/exam/practise/learning/writing/letters/beispiel-heizung'],
    ['/bn/exam/practise/writing/study/beispiel-heizung/audio/p1-1', '308 /bn/exam/practise/learning/writing/letters/beispiel-heizung/audio/p1-1'],
  ])('%s is answered %s', async (from, answer) => {
    expect(await moved(from)).toBe(answer)
  })

  test.each([
    // The query stays, the recording's too.
    ['/en/exam/practise/writing/study?x=1&y=2', '308 /en/exam/practise/learning/writing?x=1&y=2'],
    ['/en/exam/practise/writing/study/beispiel-heizung/audio/p1-1?t=3', '308 /en/exam/practise/learning/writing/letters/beispiel-heizung/audio/p1-1?t=3'],
    // An encoded key is not encoded twice.
    ['/en/exam/practise/writing/study/a%20b', '308 /en/exam/practise/learning/writing/letters/a%20b'],
    ['/en/exam/practise/writing/study/caf%C3%A9', '308 /en/exam/practise/learning/writing/letters/caf%C3%A9'],
    // A trailing slash is stripped first, as everywhere on the site; the next request moves.
    ['/en/exam/practise/writing/study/', '308 /en/exam/practise/writing/study'],
  ])('%s is answered %s', async (from, answer) => {
    expect(await moved(from)).toBe(answer)
  })

  test.each(['/en/exam/practise/writing/1', '/en/exam/practise/learning/writing', '/fr/exam/practise/writing/study'])('%s stays', async (path) => {
    expect(await moved(path)).toBe('200')
  })
})
