import { describe, expect, test } from 'vitest'

import { gradeOf, type Verdict } from '@/features/exam-area/writing/grade'
import { decideLetter, decideRuns, type Run } from './gate'

type Level = Verdict['task']['level']
const judged = (level: Level) => ({ level, quotes: ['ein Satz'], reason: { english: 'Why.', german: 'Warum.' } })
/** A run graded with these levels for task, communication, correctness and vocabulary (points: 5 B1-good, 4 B1, 3 A2-good, 2 A2). */
const run = (task: Level, communication: Level = 'B1-good', correctness: Level = 'B1-good', vocabulary: Level = 'B1-good', aboutTask = true): Run =>
  gradeOf({ aboutTask, communication: judged(communication), corrections: [], correctness: judged(correctness), task: judged(task), vocabulary: judged(vocabulary) })

describe('a B1 letter', () => {
  const b1 = (runs: Run[]) => decideRuns('b1', runs)

  test('passes with every run at B1 and 16 points or more, the task at B1-good', () => {
    expect(b1([run('B1-good', 'B1', 'B1', 'B1'), run('B1-good', 'B1-good', 'B1', 'B1'), run('B1-good')])).toEqual({ passed: true, problems: [] })
  })

  test('fails on 15 points, and says which run and why', () => {
    // 5 + 4 + 3 + 3 = 15: B1 by the table, one point short of the gate.
    const { passed, problems } = b1([run('B1-good'), run('B1-good', 'B1', 'A2-good', 'A2-good'), run('B1-good')])
    expect(passed).toBe(false)
    expect(problems).toEqual(['run 2: 15 of 20 points, at least 16 are needed'])
  })

  test('is exactly at the threshold with 16 points', () => {
    expect(b1([run('B1-good', 'B1', 'B1', 'A2-good'), run('B1-good'), run('B1-good')]).passed).toBe(true)
  })

  test('fails when the task is only B1, though the level is B1', () => {
    const { passed, problems } = b1([run('B1'), run('B1-good'), run('B1-good')])
    expect(passed).toBe(false)
    expect(problems).toEqual(['run 1: the task is B1, it must be B1-good'])
  })

  test('fails when a run comes out A2, and says so once for the level', () => {
    const { problems } = b1([run('B1-good'), run('A2-good', 'A2', 'A2', 'A2'), run('B1-good')])
    expect(problems).toContain('run 2: level A2, it must be B1')
  })

  test('fails when a run is about another task', () => {
    const { problems } = b1([run('B1-good', 'B1-good', 'B1-good', 'B1-good', false), run('B1-good'), run('B1-good')])
    expect(problems).toContain('run 1: the grader finds the letter is not about the task')
  })

  test('fails for an answer that was cut off or never came, and for runs that are missing', () => {
    const { passed, problems } = b1([run('B1-good'), { failure: 'cut-off' }, run('B1-good')])
    expect(passed).toBe(false)
    expect(problems).toEqual(['run 2: no grade (cut-off)'])
    expect(b1([run('B1-good'), run('B1-good')]).problems).toEqual(['3 runs are needed, there are 2'])
  })
})

describe('an A2 letter', () => {
  test('passes with every run at A2', () => {
    expect(decideRuns('a2', [run('A2', 'A2', 'A2', 'A2'), run('A2-good', 'A2', 'A2', 'A2'), run('A2', 'A2', 'A2', 'A2-good')]).passed).toBe(true)
  })

  test('fails with a run that comes out B1, or below A2', () => {
    const { passed, problems } = decideRuns('a2', [run('A2', 'A2', 'A2', 'A2'), run('B1-good'), run('A1', 'A1', 'A1', 'A1')])
    expect(passed).toBe(false)
    expect(problems).toEqual(['run 2: level B1, it must be A2', 'run 3: level below-A2, it must be A2'])
  })
})

describe('a variant letter', () => {
  test('is one run that must come out B1, whatever its points', () => {
    expect(decideRuns('variant-first', [run('B1', 'B1', 'B1', 'B1')]).passed).toBe(true)
    expect(decideRuns('variant-second', [run('A2-good', 'A2', 'A2', 'A2')]).problems).toEqual(['run 1: level A2, it must be B1'])
  })
})

describe('a letter', () => {
  const good = { a2: [run('A2', 'A2', 'A2', 'A2')], b1: [run('B1-good')], variantFirst: [run('B1')], variantSecond: [run('B1')] }
  const threeTimes = (one: Run) => [one, one, one]

  test('passes when every letter of it does, and names the letter that does not', () => {
    expect(decideLetter({ a2: threeTimes(good.a2[0]), b1: threeTimes(good.b1[0]), variantFirst: good.variantFirst, variantSecond: good.variantSecond })).toEqual({ passed: true, problems: [] })
    const result = decideLetter({ a2: threeTimes(run('B1-good')), b1: threeTimes(good.b1[0]), variantFirst: [run('A2', 'A2', 'A2', 'A2')], variantSecond: good.variantSecond })
    expect(result.passed).toBe(false)
    expect(result.problems.map((problem) => problem.split(':')[0])).toEqual(['A2 letter, run 1', 'A2 letter, run 2', 'A2 letter, run 3', 'variants at their first option, run 1'])
  })

  test('fails when the B1 or the A2 letter has no runs at all, as it has when nothing was graded', () => {
    expect(decideLetter({ a2: threeTimes(good.a2[0]) }).problems).toEqual(['B1 letter: 3 runs are needed, there are 0'])
    expect(decideLetter({ b1: threeTimes(good.b1[0]) }).problems).toEqual(['A2 letter: 3 runs are needed, there are 0'])
    expect(decideLetter({}).passed).toBe(false)
  })

  test('has no variant letters to grade for a letter without variants', () => {
    expect(decideLetter({ a2: threeTimes(good.a2[0]), b1: threeTimes(good.b1[0]) }).passed).toBe(true)
  })
})
