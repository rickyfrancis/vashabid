/** Pages that may never come from the client cache (#190): exercises, clocks, hand-ins, and the admin, which saves past it. */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { isAlwaysFresh } from './always-fresh'

const FRONTEND_BASE = 'app/(frontend)/[locale]'
const PAYLOAD_PAGE = 'app/(payload)/admin/[[...segments]]/page.tsx'
const FRESH_EXPORT = 'export const unstable_dynamicStaleTime = 0'

const routes = [
  'batches/[batch]/reading',
  'exams/lid/cards',
  'exams/lid/quiz/[topic]',
  'exams/lid/test/[attempt]',
  'exams/dtz-b1/mock/forms/[form]/marks',
  'exams/dtz-b1/mock/[mock]/(sitting)',
  'exams/dtz-b1/mock/[mock]/speaking/[task]/record',
  'exams/dtz-b1/mock/[mock]/speaking/(tasks)',
  'exams/dtz-b1/mock/(overview)',
  'exams/dtz-b1/practise/dictation/[task]',
  'exams/dtz-b1/practise/listening/attempt/[attempt]',
  'exams/dtz-b1/practise/listening/[task]',
  'exams/dtz-b1/practise/reading/attempt/[attempt]',
  'exams/dtz-b1/practise/reading/[task]',
  'exams/dtz-b1/practise/sheets/(overview)',
  'exams/dtz-b1/practise/sheets/[sheet]',
  'exams/dtz-b1/practise/speaking/[task]/record',
  'exams/dtz-b1/practise/speaking/[task]/(task)',
  'exams/dtz-b1/practise/writing/[task]',
  'exams/dtz-b1/words/check',
  'exams/dtz-b1/words/[topic]',
  'review',
] as const

describe('always-fresh', () => {
  it.each(routes)('%s is never kept', (route) => {
      const filePath = join(FRONTEND_BASE, route, 'page.tsx')
      const source = readFileSync(filePath, 'utf-8')
      expect(source).toContain(FRESH_EXPORT)
  })

  it('payload admin page has unstable_dynamicStaleTime = 0', () => {
    const source = readFileSync(PAYLOAD_PAGE, 'utf-8')
    expect(source).toContain(FRESH_EXPORT)
  })

  it('every page of an attempt, a recording, a quiz, a test or a sitting is listed', () => {
    const exam = readdirSync(join(FRONTEND_BASE, 'exams'), { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('page.tsx') && ['attempt', 'record', 'quiz/', 'test/', '(sitting)'].some((part) => file.includes(part)))
      .map((file) => `exams/${file.replace('/page.tsx', '')}`)

    expect(routes).toEqual(expect.arrayContaining(exam))
  })

  /** The address a page's folder stands for, with a locale and something in place of each parameter. */
  const address = (route: string) => `/en/${route.replace(/\/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '7')}`
  const pages = readdirSync(FRONTEND_BASE, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('page.tsx'))

  it.each(pages)('%s is refreshed in place only if it may be kept', (file) => {
    const isFresh = readFileSync(join(FRONTEND_BASE, file), 'utf-8').includes(FRESH_EXPORT)
    expect(isAlwaysFresh(address(file.replace(/\/?page\.tsx$/, '')))).toBe(isFresh)
  })
})

describe('the pages of Learning (#206)', () => {
  it.each(['/en/exams/dtz-b1/practise/learning', '/bn/exams/dtz-b1/practise/learning/writing', '/en/exams/dtz-b1/practise/learning/writing/how', '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung'])('%s may be kept', (pathname) => {
    expect(isAlwaysFresh(pathname)).toBe(false)
  })
})
