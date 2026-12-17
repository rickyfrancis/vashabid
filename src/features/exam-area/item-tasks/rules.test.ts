import { describe, expect, test } from 'vitest'

import { examParts, type ExamPart } from '@/features/exam/parts'
import type { ExamItemView } from '@/features/exam/types'
import { acceptedAnswers, cleanChanges, deadlineFor, graded, isOver, minutesUnderExamConditions, msLeft, notCounted } from './rules'

const choice: ExamItemView = { options: ['1. Stock', '2. Stock', 'anderer Stock'], prompt: 'Wohin?', type: 'choice' }
const trueFalse: ExamItemView = { options: [], prompt: 'Es regnet.', type: 'true-false' }
const match: ExamItemView = { options: [], prompt: 'Frau Berg sucht …', type: 'match' }

describe('what can be an answer (#139)', () => {
  test('a choice has its options, a statement richtig and falsch, a situation the ads and "none fits"', () => {
    expect(acceptedAnswers(choice, { part: 'lesen-1', targets: 1 })).toEqual(['a', 'b', 'c'])
    expect(acceptedAnswers(trueFalse, { part: 'lesen-4', targets: 1 })).toEqual(['richtig', 'falsch'])
    expect(acceptedAnswers(match, { part: 'lesen-2', targets: 3 })).toEqual(['a', 'b', 'c', 'x'])
  })

  test('from the browser only answers to the items of this attempt are taken, and null to empty one', () => {
    const task = { items: [choice, trueFalse, choice], part: 'lesen-3' as const, targets: 1 }
    expect(cleanChanges({ 0: 'b', 1: 'richtig' }, task, [0, 1, 2])).toEqual({ 0: 'b', 1: 'richtig' })
    expect(cleanChanges({ 0: null }, task, [0])).toEqual({ 0: null })
    expect(cleanChanges({ 0: 'd', 1: 'a', 2: 'a', 7: 'a', x: 'a' }, task, [0, 1])).toEqual({})
    for (const nonsense of [null, undefined, 'a', 5, ['a'], { 0: { a: 1 } }]) expect(cleanChanges(nonsense, task, [1])).toEqual({})
  })
})

describe('grading', () => {
  test('says item by item whether it is right, only for the items asked; an empty one is wrong', () => {
    expect(graded([0, 1, 2], ['a', 'x', 'c'], { 0: 'a', 1: 'b' })).toEqual({ 0: true, 1: false, 2: false })
    expect(graded([1], ['a', 'x', 'c'], { 0: 'a', 1: 'x' })).toEqual({ 1: true })
  })
})

test('an item that the task does not have any more counts as nothing', () => {
  expect(graded([0, 1, 5], ['a', 'b'], { 0: 'a' })).toEqual({ 0: true, 1: false })
})

test('answers that are not in the result, or another one is, were not counted', () => {
  expect(notCounted({ 0: 'a', 1: 'b', 2: 'c', 3: null }, { 0: 'a', 1: 'a', 3: null })).toEqual({ 1: 'b', 2: 'c' })
  expect(notCounted({ 0: null }, {})).toEqual({})
  expect(notCounted({ 0: null }, { 0: 'a' })).toEqual({ 0: null })
})

describe('the time under exam conditions', () => {
  test('the parts of reading share the 45 minutes the exam has for all of it', () => {
    const reading = (Object.keys(examParts) as ExamPart[]).filter((part) => part.startsWith('lesen'))
    const minutes = reading.map((part) => (minutesUnderExamConditions[part] ?? 0) * examParts[part].tasksPerForm)
    expect(minutes.every((each) => each > 0)).toBe(true)
    expect(minutes.reduce((sum, each) => sum + each, 0)).toBe(45)
  })

  test('ends when its minutes are over, with a few seconds of grace for the last answer', () => {
    const begun = new Date('2026-06-01T10:00:00Z')
    const deadline = deadlineFor('lesen-2', begun)
    expect(deadline).toEqual(new Date('2026-06-01T10:10:00Z'))
    expect(msLeft(deadline, new Date('2026-06-01T10:04:00Z'))).toBe(360_000)
    expect(msLeft(deadline, new Date('2026-06-01T11:00:00Z'))).toBe(0)
    expect(isOver(deadline, new Date('2026-06-01T10:10:04Z'))).toBe(false)
    expect(isOver(deadline, new Date('2026-06-01T10:10:06Z'))).toBe(true)
    expect(isOver(null, new Date('2027-06-01T10:10:06Z'))).toBe(false)
  })
})
