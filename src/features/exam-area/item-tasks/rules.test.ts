import { describe, expect, test } from 'vitest'

import { examParts, type ExamPart } from '@/features/exam/parts'
import type { ExamItemView } from '@/features/exam/types'
import { acceptedAnswers, cleanChanges, deadlineFor, graded, isOver, listeningTime, minutesUnderExamConditions, msLeft, notCounted, notKept, withChanges } from './rules'

const choice: ExamItemView = { options: ['1. Stock', '2. Stock', 'anderer Stock'], prompt: 'Wohin?', type: 'choice' }
const trueFalse: ExamItemView = { options: [], prompt: 'Es regnet.', type: 'true-false' }
const match: ExamItemView = { options: [], prompt: 'Frau Berg sucht …', type: 'match' }

describe('what can be an answer (#139)', () => {
  test('a choice has its options, a statement richtig and falsch, a situation the ads and "none fits"', () => {
    expect(acceptedAnswers(choice, { part: 'lesen-1', targets: 1 })).toEqual(['a', 'b', 'c'])
    expect(acceptedAnswers(trueFalse, { part: 'lesen-4', targets: 1 })).toEqual(['richtig', 'falsch'])
    expect(acceptedAnswers(match, { part: 'lesen-2', targets: 3 })).toEqual(['a', 'b', 'c', 'x'])
  })

  test('from the browser only answers to the items of this attempt are taken, each with its time, and null to empty one', () => {
    const task = { items: [choice, trueFalse, choice], part: 'lesen-3' as const, targets: 1 }
    const given = (answer: unknown, at: unknown = 5) => ({ answer, at })
    expect(cleanChanges({ 0: given('b'), 1: given('richtig', 7) }, task, [0, 1, 2])).toEqual({ 0: given('b'), 1: given('richtig', 7) })
    expect(cleanChanges({ 0: given(null) }, task, [0])).toEqual({ 0: given(null) })
    expect(cleanChanges({ 0: given('d'), 1: given('a'), 2: given('a'), 7: given('a'), x: given('a') }, task, [0, 1])).toEqual({})
    for (const at of [undefined, null, '5', 1.5, -1, Infinity, 2 ** 60]) expect(cleanChanges({ 0: { answer: 'b', at } }, task, [0])).toEqual({})
    for (const nonsense of [null, undefined, 'a', 5, ['a'], { 0: 'b' }, { 0: null }, { 0: { a: 1 } }]) expect(cleanChanges(nonsense, task, [0])).toEqual({})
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

describe('which answer counts: the one given last, not the one that arrives last', () => {
  const kept = { answeredAt: { 0: 10, 1: 10 }, answers: { 0: 'a', 1: 'b' } }

  test('a newer change replaces the answer, an older one does not, and the same one changes nothing', () => {
    expect(withChanges(kept, { 0: { answer: 'c', at: 11 }, 1: { answer: 'c', at: 9 }, 2: { answer: 'a', at: 1 } })).toEqual({
      answeredAt: { 0: 11, 1: 10, 2: 1 },
      answers: { 0: 'c', 1: 'b', 2: 'a' },
    })
    expect(withChanges(kept, { 0: { answer: 'a', at: 10 } })).toEqual(kept)
    expect(withChanges(kept, { 0: { answer: null, at: 11 } }).answers).toEqual({ 0: null, 1: 'b' })
  })

  test('a change is still to be sent until the server has exactly it, or a newer one', () => {
    const changes = { 0: { answer: 'a', at: 10 }, 1: { answer: 'c', at: 9 }, 2: { answer: 'a', at: 1 } }
    expect(notKept(changes, kept)).toEqual({ 2: { answer: 'a', at: 1 } })
    expect(notKept({ 0: { answer: 'b', at: 11 }, 1: { answer: 'c', at: 10 } }, kept)).toEqual({ 0: { answer: 'b', at: 11 }, 1: { answer: 'c', at: 10 } })
    expect(notKept({ 0: { answer: null, at: 11 } }, kept)).toEqual({ 0: { answer: null, at: 11 } })
  })

  test('not counted is what the result has neither as it was given nor from later', () => {
    expect(notCounted({ 0: { answer: 'c', at: 11 }, 1: { answer: 'c', at: 9 }, 2: { answer: 'a', at: 1 } }, kept)).toEqual({ 0: 'c', 2: 'a' })
    // The same answer counts, whenever it was given; and nothing is as good as empty.
    expect(notCounted({ 0: { answer: 'a', at: 11 }, 2: { answer: null, at: 1 } }, kept)).toEqual({})
    expect(notCounted({ 0: { answer: null, at: 11 } }, kept)).toEqual({ 0: null })
  })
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

describe('the time of a listening task under exam conditions (#146)', () => {
  test('is 10 seconds to read each item before the recording, the recording once, and 10 seconds to answer each item after it', () => {
    expect(listeningTime('hoeren-1', 24.83)).toEqual({ answeringMs: 10_000, readingMs: 10_000, recordingMs: 24_830 })
    expect(listeningTime('hoeren-3', 44)).toEqual({ answeringMs: 20_000, readingMs: 20_000, recordingMs: 44_000 })
    expect(listeningTime('hoeren-4', 63.07)).toEqual({ answeringMs: 30_000, readingMs: 30_000, recordingMs: 63_070 })
  })

  test('ends when all three are over: the server holds that deadline', () => {
    const begun = new Date('2026-06-01T10:00:00Z')
    expect(deadlineFor('hoeren-3', begun, 44)).toEqual(new Date('2026-06-01T10:01:24Z'))
    expect(() => deadlineFor('hoeren-2', begun)).toThrow(/length of its recording/)
  })
})
