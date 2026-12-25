import { describe, expect, test } from 'vitest'

import { keptFrom, origins, originOf, withOrigin } from './origin'

describe('where a page was opened from (#170)', () => {
  test('only a name on the list counts; anything else, also a list of names or an address, is no origin', () => {
    expect(originOf('exam')).toBe('exam')
    for (const other of [undefined, null, '', 'Exam', 'exam ', 'https://example.org', '//example.org', '/exams/dtz-b1', ['exam'], ['exam', 'exam'], 1]) {
      expect(originOf(other)).toBeNull()
    }
  })

  test.each([
    // The old name, in bookmarks and in pages kept open.
    ['exam', { exam: 'dtz-b1', page: 'today' }],
    ['today', { exam: 'dtz-b1', page: 'today' }],
  ] as const)('"%s" names an exam and a page of it (#216)', (name, place) => {
    expect(originOf(name)).toBe(name)
    expect(origins[name]).toEqual(place)
  })

  test('a place on a page keeps its place behind the query (#216)', () => {
    expect(withOrigin('/exams/lid#quiz', 'today')).toBe('/exams/lid?from=today#quiz')
  })

  test.each([
    ['/review', 'exam', '/review?from=exam'],
    ['/grammar/passiv#exercises', 'exam', '/grammar/passiv?from=exam#exercises'],
    ['/exams/lid', 'today', '/exams/lid?from=today'],
    ['/exams/lid/quiz/staat', 'today', '/exams/lid/quiz/staat?from=today'],
    // Only the pages that show a way back by it keep it.
    ['/words/haus', 'exam', '/words/haus'],
    ['/exams/dtz-b1', 'today', '/exams/dtz-b1'],
    ['/exams/lid', 'elsewhere', '/exams/lid'],
    ['/exams/lid', ['today', 'today'], '/exams/lid'],
  ])('a link to %s from a page opened with %j leads to %s (#216)', (href, from, expected) => {
    expect(keptFrom(href, from)).toBe(expected)
  })

  test('is added to an address with or without a query', () => {
    expect(withOrigin('/review')).toBe('/review?from=exam')
    expect(withOrigin('/grammar/dative')).toBe('/grammar/dative?from=exam')
    expect(withOrigin('/shadowing?sentence=reading-7')).toBe('/shadowing?sentence=reading-7&from=exam')
  })
})
