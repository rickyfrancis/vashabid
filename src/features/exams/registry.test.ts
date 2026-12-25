import { describe, expect, test } from 'vitest'

import { examKeys, exams, isExamKey } from './registry'

describe('the registry of exams (#213)', () => {
  test('lists each exam with its stored key, its name and the address of its home', () => {
    expect(examKeys.map((key) => exams[key])).toMatchObject([
      { key: 'dtz-b1', name: 'DTZ B1', home: '/exams/dtz-b1' },
      { key: 'lid', name: 'Leben in Deutschland', home: '/exams/lid' },
    ])
  })

  test('knows a key from anything else that arrives', () => {
    expect(examKeys.filter(isExamKey)).toEqual([...examKeys])
    for (const other of ['exam', 'home', 'ai', 'DTZ-B1', '', null, undefined, 1, ['lid']]) expect(isExamKey(other)).toBe(false)
  })
})
