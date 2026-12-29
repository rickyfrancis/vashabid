import { describe, expect, test } from 'vitest'

import { attemptNumberFor, cleanStatement, correctCheck, endCheck, judge, resultsOf, scoreOf, verdictOf, type AnswerKey } from './check'
import { questionsOf } from './table'

const right = (letter: null | string = null) => ({ right: letter, wrong: false })
const wrong = (letter: null | string = null) => ({ right: letter, wrong: true })

describe('judging an answer by the key', () => {
  test('counts an empty answer as wrong, whatever the key knows', () => {
    expect(judge(null, undefined)).toBe('wrong')
    expect(judge(null, { right: 'a' })).toBe('wrong')
  })

  test('scores by a known right letter', () => {
    expect([judge('a', { right: 'a' }), judge('b', { right: 'a' })]).toEqual(['right', 'wrong'])
  })

  test('takes an answer known to be wrong for wrong, and asks about every other', () => {
    expect(judge('b', { wrong: ['b'] })).toBe('wrong')
    expect(judge('c', { wrong: ['b'] })).toBe('ask')
    expect(judge('c', undefined)).toBe('ask')
  })

  test('shows an asked answer as right until the learner says otherwise', () => {
    expect(verdictOf('c', undefined)).toEqual({ asked: true, right: null, wrong: false })
    expect(verdictOf('c', undefined, wrong('a'))).toEqual({ asked: true, right: 'a', wrong: true })
    expect(verdictOf('b', { right: 'c' })).toEqual({ asked: false, right: 'c', wrong: true })
    expect(verdictOf(null, undefined)).toEqual({ asked: false, right: null, wrong: true })
    // What is wrong can still be given its right letter.
    expect(verdictOf(null, undefined, wrong('b'))).toEqual({ asked: false, right: 'b', wrong: true })
    expect(verdictOf('a', { wrong: ['a'] }, wrong('b'))).toEqual({ asked: false, right: 'b', wrong: true })
  })
})

describe('a check that ends', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }

  test('makes an answer left as right the key, and a right letter given the key', () => {
    const { key, said } = endCheck(parts, answers, {}, { 2: wrong('c') })
    expect(key).toEqual({ 1: { right: 'a' }, 2: { right: 'c' }, 3: { right: 'c' } })
    // Also what was only left standing is kept, so that another sheet's correction can not change what this one said.
    expect(said).toEqual({ 1: right(), 2: wrong('c'), 3: right() })
  })

  test('keeps an answer marked wrong without the right letter as known wrong', () => {
    const { key } = endCheck(parts, answers, {}, { 2: wrong(), 4: wrong() })
    expect(key).toEqual({ 1: { right: 'a' }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
  })

  test('learns the right letter of an empty answer when it is given', () => {
    expect(endCheck(parts, answers, {}, { 4: wrong('a') }).key[4]).toEqual({ right: 'a' })
  })

  test('adds up the letters known to be wrong, without guessing the third', () => {
    const { key } = endCheck(parts, { 2: 'c' }, { 2: { wrong: ['b'] } }, { 2: wrong() })
    expect(key[2]).toEqual({ wrong: ['b', 'c'] })
  })

  test('knows that the other of richtig and falsch is right', () => {
    expect(endCheck(['hoeren-3'], { 10: 'richtig' }, {}, { 10: wrong() }).key[10]).toEqual({ right: 'falsch' })
  })

  test('asks nothing about what the key decides, and leaves it as it is', () => {
    const before: AnswerKey = { 1: { right: 'b' }, 2: { wrong: ['b'] } }
    const { key, said } = endCheck(parts, answers, before, {})
    expect(key).toEqual({ 1: { right: 'b' }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
    expect(said).toEqual({ 3: right() })
  })

  test('takes no statement about a question that is not on the sheet, or that the key decides', () => {
    const { key, said } = endCheck(parts, answers, { 1: { right: 'b' } }, { 1: right(), 5: wrong('a') })
    expect(key[1]).toEqual({ right: 'b' })
    expect(key[5]).toBeUndefined()
    expect(said[1]).toBeUndefined()
    expect(said[5]).toBeUndefined()
  })
})

describe('the results of a sheet', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }

  test('follow the key, then what the learner said on this sheet; empty is wrong', () => {
    expect(resultsOf(parts, answers, { 1: { right: 'c' }, 2: { wrong: ['b'] } }, { 3: wrong() })).toEqual({ 1: false, 2: false, 3: false, 4: false })
    expect(resultsOf(parts, answers, { 1: { right: 'a' } }, { 1: wrong() })).toEqual({ 1: true, 2: true, 3: true, 4: false })
  })

  test('of only the parts of the sheet', () => {
    expect(Object.keys(resultsOf(['lesen-4'], {}, {}, {}))).toEqual(['37', '38', '39'])
  })
})

describe('a finished check that is corrected', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }
  const finished = endCheck(parts, answers, {}, { 2: wrong('a'), 4: wrong('b') })

  test('rewrites the key where the learner says something else now', () => {
    const { key, said } = correctCheck(parts, answers, finished.key, finished.said, { 1: wrong('c'), 2: right() })
    expect(key).toEqual({ 1: { right: 'c' }, 2: { right: 'b' }, 3: { right: 'c' }, 4: { right: 'b' } })
    expect(said).toMatchObject({ 1: wrong('c'), 2: right() })
  })

  test('forgets a right letter that is taken back, keeping what is known to be wrong', () => {
    const { key } = correctCheck(parts, answers, finished.key, finished.said, { 1: wrong(), 2: wrong(), 4: wrong() })
    expect(key).toEqual({ 1: { wrong: ['a'] }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
  })

  test('changes nothing where the learner says what is shown', () => {
    const { key } = correctCheck(parts, answers, finished.key, finished.said, { 1: right(), 2: wrong('a'), 3: right() })
    expect(key).toEqual(finished.key)
  })

  test('can change what a known key decided on a repeat', () => {
    const { key } = correctCheck(parts, { 1: 'b' }, { 1: { right: 'a' } }, {}, { 1: right() })
    expect(key[1]).toEqual({ right: 'b' })
  })
})

describe('a statement as the browser sends it', () => {
  test('has a flag, and a letter of the question or none', () => {
    expect(cleanStatement(1, { right: 'c', wrong: true })).toEqual(wrong('c'))
    expect(cleanStatement(1, { right: null, wrong: false })).toEqual(right())
    // A right answer is not also another letter.
    expect(cleanStatement(1, { right: 'c', wrong: false })).toEqual(right())
    for (const sent of [{ right: 'd', wrong: true }, { right: 'a' }, { wrong: 'yes', right: null }, null, 'wrong']) expect(cleanStatement(1, sent)).toBeNull()
    expect(cleanStatement(46, right())).toBeNull()
  })
})

describe('the score', () => {
  const allRight = (parts: Parameters<typeof resultsOf>[0]) => Object.fromEntries(questionsOf(parts).map(({ number }) => [number, true]))

  test('counts each Teil, each area and all, without a level for a part of the exam', () => {
    const results = { ...allRight(['hoeren-1', 'hoeren-2', 'lesen-1']), 2: false, 7: false }
    expect(scoreOf(['hoeren-1', 'hoeren-2', 'lesen-1'], results)).toEqual({
      areas: [{ area: 'hoeren', right: 7, total: 9 }, { area: 'lesen', right: 5, total: 5 }],
      level: null,
      right: 12,
      teile: [{ area: 'hoeren', right: 3, teil: 1, total: 4 }, { area: 'hoeren', right: 4, teil: 2, total: 5 }, { area: 'lesen', right: 5, teil: 1, total: 5 }],
      total: 14,
    })
  })

  test('has the level of the exam only when all 45 were done', () => {
    const parts = ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'] as const
    const at = (points: number) => scoreOf(parts, Object.fromEntries(questionsOf(parts).map(({ number }) => [number, number <= points]))).level
    expect([at(19), at(20), at(32), at(33), at(45)]).toEqual(['below-A2', 'A2', 'A2', 'B1', 'B1'])
    expect(scoreOf(parts.slice(0, 8), allRight(parts.slice(0, 8))).level).toBeNull()
  })
})

describe('the number of an attempt', () => {
  test('is 1 where no earlier finished sheet of the test shares a Teil', () => {
    expect(attemptNumberFor(['hoeren-1'], [])).toBe(1)
    expect(attemptNumberFor(['lesen-1'], [{ attemptNumber: 1, parts: ['hoeren-1', 'hoeren-2'] }])).toBe(1)
  })

  test('is one more than the highest among those that do', () => {
    const earlier = [
      { attemptNumber: 3, parts: ['lesen-1' as const] },
      { attemptNumber: 2, parts: ['hoeren-1' as const] },
      { attemptNumber: 7, parts: ['lesen-5' as const] },
    ]
    expect(attemptNumberFor(['hoeren-1', 'lesen-1'], earlier)).toBe(4)
  })
})
