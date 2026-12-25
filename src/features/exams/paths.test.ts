import { describe, expect, test } from 'vitest'

import { examAppPath, examPath, isExamAddress } from './paths'
import { exams } from './registry'

describe('the addresses of an exam', () => {
  test('its home is under /exams, by its key', () => {
    expect(exams['dtz-b1'].home).toBe('/exams/dtz-b1')
    expect(exams.lid.home).toBe('/exams/lid')
  })

  test('a page is below the home', () => {
    expect(examPath('dtz-b1')).toBe('/exams/dtz-b1')
    expect(examPath('dtz-b1', 'practise', 'reading', 'attempt', 7)).toBe('/exams/dtz-b1/practise/reading/attempt/7')
    expect(examPath('lid', 'test', 3)).toBe('/exams/lid/test/3')
  })

  test('its folder under app/, as `revalidatePath` names it', () => {
    expect(examAppPath('dtz-b1', 'mock', '[mock]', '(sitting)')).toBe('/(frontend)/[locale]/exams/dtz-b1/mock/[mock]/(sitting)')
  })

  test.each(['/exams/dtz-b1', '/exams/dtz-b1/words', '/exams/lid', '/exams/lid/cards'])('%s is inside an exam', (pathname) => {
    expect(isExamAddress(pathname)).toBe(true)
  })

  test.each(['/', '/exams', '/exams/lidl', '/review'])('%s is not', (pathname) => {
    expect(isExamAddress(pathname)).toBe(false)
  })
})
