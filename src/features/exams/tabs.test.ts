import { describe, expect, test } from 'vitest'

import { exams } from './registry'
import { examOfAddress, examTabs } from './tabs'

const both = ['dtz-b1', 'lid'] as const
const shown = (exam: 'dtz-b1' | 'lid', granted: readonly ('dtz-b1' | 'lid')[]) => examTabs(exam, granted).map(({ label, href }) => [label, href])

describe('the tabs of each exam (#216)', () => {
  test('each exam declares its own in the registry, each below its home', () => {
    expect(exams['dtz-b1'].tabs.map(({ key }) => key)).toEqual(['today', 'practise', 'words', 'results'])
    expect(exams.lid.tabs.map(({ key }) => key)).toEqual(['overview', 'cards', 'quiz', 'test'])
  })

  test('the DTZ: Today, Practise, Words, Results and the hub for an account with more than one exam', () => {
    expect(shown('dtz-b1', both)).toEqual([
      ['today', '/exams/dtz-b1'], ['practise', '/exams/dtz-b1/practise'], ['words', '/exams/dtz-b1/words'], ['results', '/exams/dtz-b1/results'], ['exams', '/exams'],
    ])
  })

  test('"Leben in Deutschland": Overview, Cards, Quiz, Test and the hub; quiz and test are places of the overview', () => {
    expect(shown('lid', both)).toEqual([
      ['overview', '/exams/lid'], ['cards', '/exams/lid/cards'], ['quiz', '/exams/lid#quiz'], ['test', '/exams/lid#test'], ['exams', '/exams'],
    ])
  })

  test('an account with only one exam has no tab for the hub', () => {
    expect(shown('dtz-b1', ['dtz-b1']).map(([label]) => label)).toEqual(['today', 'practise', 'words', 'results'])
    expect(shown('lid', ['lid']).map(([label]) => label)).toEqual(['overview', 'cards', 'quiz', 'test'])
  })

  test.each([
    ['dtz-b1', '/exams/dtz-b1', 'today'],
    ['dtz-b1', '/exams/dtz-b1/practise/speaking/12', 'practise'],
    ['dtz-b1', '/exams/dtz-b1/words/wohnen', 'words'],
    ['dtz-b1', '/exams/dtz-b1/results', 'results'],
    ['lid', '/exams/lid', 'overview'],
    ['lid', '/exams/lid/cards', 'cards'],
    ['lid', '/exams/lid/quiz/staat', 'quiz'],
    ['lid', '/exams/lid/test/4', 'test'],
    ['dtz-b1', '/exams', 'exams'],
  ] as const)('marks one tab of %s as current on %s: %s', (exam, at, name) => {
    expect(examTabs(exam, both).filter(({ isCurrent }) => isCurrent(at)).map(({ label }) => label)).toEqual([name])
  })

  test('knows whose page an address is', () => {
    expect(['/exams/dtz-b1', '/exams/lid/quiz/staat', '/exams', '/exams/lidl', '/review'].map(examOfAddress)).toEqual(['dtz-b1', 'lid', null, null, null])
  })
})
