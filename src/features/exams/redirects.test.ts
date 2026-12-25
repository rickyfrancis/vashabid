// @vitest-environment node
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import { describe, expect, test } from 'vitest'

import { oldExamRedirects } from './redirects'

const moved = async (path: string) => {
  const response = await unstable_getResponseFromNextConfig({
    nextConfig: { redirects: async () => oldExamRedirects },
    url: `https://example.com${path}`,
  })
  const location = response.headers.get('location')
  if (!location) return `${response.status}`
  const { pathname, search } = new URL(location)
  return `${response.status} ${pathname}${search}`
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
