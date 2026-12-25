// @vitest-environment node
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { getRewrittenUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import { describe, expect, test } from 'vitest'

import { oldExamRedirects, oldExamRewrites } from './redirects'

const moved = async (path: string, headers: Record<string, string> = {}) => {
  const response = await unstable_getResponseFromNextConfig({
    headers,
    nextConfig: { redirects: async () => oldExamRedirects, rewrites: async () => ({ afterFiles: [], beforeFiles: oldExamRewrites, fallback: [] }) },
    url: `https://example.com${path}`,
  })
  const location = response.headers.get('location')
  const rewritten = getRewrittenUrl(response)
  const to = location ?? rewritten
  if (!to) return `${response.status}`
  const { pathname, search } = new URL(to)
  return `${location ? response.status : 'served at'} ${pathname}${search}`
}

/** Every folder of the two exams with a page or a route, as an address: each was at `/exam` before (#215). */
const routesOf = (exam: string) => {
  const root = join('app/(frontend)/[locale]/exams', exam)
  return readdirSync(root, { recursive: true })
    .map(String)
    .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file))
    .map((file) =>
      dirname(file)
        .split('/')
        .filter((segment) => segment !== '.' && !segment.startsWith('('))
        .map((segment) => segment.replace(/^\[.*\]$/, '7'))
        .map((segment) => `/${segment}`)
        .join(''),
    )
}

const oldAddresses = [
  ...routesOf('dtz-b1').map((rest) => [`/exam${rest}`, `/exams/dtz-b1${rest}`]),
  ...routesOf('lid').map((rest) => [`/exam/lid${rest}`, `/exams/lid${rest}`]),
]

describe('every old address of an exam', () => {
  test('there are old addresses to check, the homes among them', () => {
    expect(oldAddresses.length).toBeGreaterThan(50)
    expect(oldAddresses).toContainEqual(['/exam', '/exams/dtz-b1'])
    expect(oldAddresses).toContainEqual(['/exam/lid', '/exams/lid'])
  })

  test.each(oldAddresses)('%s moves to %s, in both languages, with its query', async (from, to) => {
    for (const locale of ['en', 'bn']) {
      expect(await moved(`/${locale}${from}?from=exam&x=1`)).toBe(`308 /${locale}${to}?from=exam&x=1`)
    }
  })

  test.each([
    ['/en/exam/no/such/page', '308 /en/exams/dtz-b1/no/such/page'],
    ['/en/exam/practise/learning/writing/letters/caf%C3%A9', '308 /en/exams/dtz-b1/practise/learning/writing/letters/caf%C3%A9'],
  ])('%s is answered %s', async (from, answer) => {
    expect(await moved(from)).toBe(answer)
  })

  test.each(['/en/exams', '/en/exams/dtz-b1', '/bn/exams/lid/cards', '/en/examples', '/fr/exam'])('%s stays', async (path) => {
    expect(await moved(path)).toBe('200')
  })
})

/** The study pages moved under Practise's Learning tab (#206), and then with the exam: in one step from the first. */
describe('the old addresses of the study pages', () => {
  const NEW = '/exams/dtz-b1/practise/learning/writing'

  test.each([
    ['/en/exam/practise/writing/study', `308 /en${NEW}`],
    ['/bn/exam/practise/writing/study/how', `308 /bn${NEW}/how`],
    ['/en/exam/practise/writing/study/beispiel-heizung', `308 /en${NEW}/letters/beispiel-heizung`],
    ['/bn/exam/practise/writing/study/beispiel-heizung/audio/p1-1?t=3', `308 /bn${NEW}/letters/beispiel-heizung/audio/p1-1?t=3`],
    // An encoded key is not encoded twice.
    ['/en/exam/practise/writing/study/a%20b', `308 /en${NEW}/letters/a%20b`],
  ])('%s is answered %s', async (from, answer) => {
    expect(await moved(from)).toBe(answer)
  })
})

/**
 * A tab still open on the build of before posts to the old addresses, and reads a redirect as a session that ended. Its
 * requests are answered at the new place instead, for a while (`oldExamRewrites`).
 */
describe('a request of a page from before the move', () => {
  test.each([
    // Answers, a letter's requests, a server action.
    [{ 'content-type': 'application/json' }, '/en/exam/practise/writing/requests', '/en/exams/dtz-b1/practise/writing/requests'],
    [{ 'content-type': 'application/json' }, '/bn/exam/lid/answer', '/bn/exams/lid/answer'],
    [{ 'content-type': 'application/json' }, '/en/exam/practise/listening/attempt/7/answers', '/en/exams/dtz-b1/practise/listening/attempt/7/answers'],
    [{ 'content-type': 'text/plain;charset=UTF-8' }, '/en/exam', '/en/exams/dtz-b1'],
    // A recording and a photo.
    [{ 'content-type': 'application/octet-stream' }, '/en/exam/practise/speaking/recordings?take=a&size=3', '/en/exams/dtz-b1/practise/speaking/recordings?take=a&size=3'],
    [{ 'content-type': 'application/octet-stream' }, '/en/exam/practise/writing/photos?letter=2', '/en/exams/dtz-b1/practise/writing/photos?letter=2'],
    // What a script reads: a recording of a task, a tapped word.
    [{ 'sec-fetch-dest': 'empty' }, '/en/exam/practise/listening/attempt/7/audio', '/en/exams/dtz-b1/practise/listening/attempt/7/audio'],
    [{ 'sec-fetch-dest': 'empty' }, '/en/exam/practise/reading/words/der-mann', '/en/exams/dtz-b1/practise/reading/words/der-mann'],
    [{ 'content-type': 'application/json' }, '/en/exam/practise/writing/study/how', '/en/exams/dtz-b1/practise/learning/writing/how'],
  ] as const)('%j to %s is served at %s', async (headers, from, to) => {
    expect(await moved(from, headers)).toBe(`served at ${to}`)
  })

  /** Opening an address, a link or a player's own loading moves on for good, as before. */
  test.each(['document', 'audio', 'image'])('a request for a %s is redirected', async (destination) => {
    expect(await moved('/en/exam/words', { 'sec-fetch-dest': destination })).toBe('308 /en/exams/dtz-b1/words')
  })

  /**
   * A visit, also one that posts a form without scripts: a 308 keeps method and body, so the browser posts it again to the
   * new page, which is then shown under its own address, with the headers of that address.
   */
  test.each([
    { 'content-type': 'multipart/form-data; boundary=x', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
    { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-mode': 'navigate' },
    { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'navigate' },
  ] as Record<string, string>[])('a visit with %j is redirected, never served in place', async (headers) => {
    for (const [from, to] of [
      ['/en/exam/practise/speaking/3/record', '/en/exams/dtz-b1/practise/speaking/3/record'],
      ['/bn/exam/lid', '/bn/exams/lid'],
      ['/en/exam/practise/writing/study/how', '/en/exams/dtz-b1/practise/learning/writing/how'],
    ]) {
      expect(await moved(from!, headers)).toBe(`308 ${to}`)
      const rewritten = await unstable_getResponseFromNextConfig({
        headers,
        nextConfig: { rewrites: async () => ({ afterFiles: [], beforeFiles: oldExamRewrites, fallback: [] }) },
        url: `https://example.com${from}`,
      })
      expect(getRewrittenUrl(rewritten)).toBeNull()
    }
  })

  test('the new addresses are left alone', async () => {
    expect(await moved('/en/exams/dtz-b1/practise/writing/requests', { 'content-type': 'application/json' })).toBe('200')
  })
})
