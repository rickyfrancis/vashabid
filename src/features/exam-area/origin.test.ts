import { describe, expect, test } from 'vitest'

import { originOf, withOrigin } from './origin'

describe('where a page was opened from (#170)', () => {
  test('only a name on the list counts; anything else, also a list of names or an address, is no origin', () => {
    expect(originOf('exam')).toBe('exam')
    for (const other of [undefined, null, '', 'Exam', 'exam ', 'https://example.org', '//example.org', '/exams/dtz-b1', ['exam'], ['exam', 'exam'], 1]) {
      expect(originOf(other)).toBeNull()
    }
  })

  test('is added to an address with or without a query', () => {
    expect(withOrigin('/review')).toBe('/review?from=exam')
    expect(withOrigin('/grammar/dative')).toBe('/grammar/dative?from=exam')
    expect(withOrigin('/shadowing?sentence=reading-7')).toBe('/shadowing?sentence=reading-7&from=exam')
  })
})
