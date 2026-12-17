import { describe, expect, test } from 'vitest'

import { back, beginRun, isFinished, next, pause, speakingSteps, start, stepOf, timeLeft } from './run'

const minute = 60_000
const at = (time: string) => Date.parse(`2026-06-01T${time}.000Z`)

describe('the steps of a speaking task for two', () => {
  test.each([
    ['sprechen-1', [['1A', 'A', 60], ['1B', 'A', 60], ['1A', 'B', 60], ['1B', 'B', 60]]],
    ['sprechen-2', [['2A', 'A', 90], ['2B', 'A', 90], ['2A', 'B', 90], ['2B', 'B', 90]]],
    ['sprechen-3', [['3', 'both', 360]]],
  ] as const)('%s: first A, then B, or both together', (part, steps) => {
    expect(speakingSteps(part).map(({ seconds, speaker, stage }) => [stage, speaker, seconds])).toEqual(steps)
  })

  test('the three parts take the 16 minutes the exam has for two people', () => {
    const seconds = (['sprechen-1', 'sprechen-2', 'sprechen-3'] as const).flatMap(speakingSteps).reduce((sum, step) => sum + step.seconds, 0)
    expect(seconds).toBe(16 * 60)
  })
})

describe('a run through a speaking task', () => {
  const begun = beginRun('sprechen-1')

  test('begins with the first step, its clock still standing', () => {
    expect(stepOf(begun)).toMatchObject({ speaker: 'A', stage: '1A' })
    expect(timeLeft(begun, at('10:00:00'))).toBe(minute)
    expect(isFinished(begun)).toBe(false)
  })

  test('the clock follows the time of day, however long nobody looked', () => {
    const running = start(begun, at('10:00:00'))
    expect(timeLeft(running, at('10:00:01'))).toBe(59_000)
    // Nothing ran in between: the phone was locked.
    expect(timeLeft(running, at('10:00:45'))).toBe(15_000)
    expect(timeLeft(running, at('10:07:00'))).toBe(0)
  })

  test('a step does not end by itself when its time is over', () => {
    const running = start(begun, at('10:00:00'))
    expect(timeLeft(running, at('10:02:00'))).toBe(0)
    expect(stepOf(running)).toMatchObject({ speaker: 'A', stage: '1A' })
  })

  test('a pause takes no time', () => {
    const paused = pause(start(begun, at('10:00:00')), at('10:00:20'))
    expect(timeLeft(paused, at('11:30:00'))).toBe(40_000)

    const again = start(paused, at('11:30:00'))
    expect(timeLeft(again, at('11:30:10'))).toBe(30_000)
  })

  test('starting a running clock and pausing a standing one change nothing', () => {
    const running = start(begun, at('10:00:00'))
    expect(start(running, at('10:00:30'))).toEqual(running)
    const paused = pause(running, at('10:00:20'))
    expect(pause(paused, at('10:00:50'))).toEqual(paused)
  })

  test('a device clock that is set back gives no extra time', () => {
    const running = start(begun, at('10:00:00'))
    expect(timeLeft(running, at('09:00:00'))).toBe(minute)
    expect(timeLeft(pause(running, at('09:00:00')), at('10:00:00'))).toBe(minute)
  })

  test('the next step begins with its whole time and a standing clock, and so does the one gone back to', () => {
    const second = next(start(begun, at('10:00:00')))
    expect(stepOf(second)).toMatchObject({ speaker: 'A', stage: '1B' })
    expect(timeLeft(second, at('10:00:30'))).toBe(minute)

    const first = back(start(second, at('10:01:00')))
    expect(stepOf(first)).toMatchObject({ speaker: 'A', stage: '1A' })
    expect(timeLeft(first, at('10:05:00'))).toBe(minute)
    expect(back(first)).toEqual(first)
  })

  test('ends after the last step, from where one can still go back', () => {
    const finished = next(next(next(next(begun))))
    expect(isFinished(finished)).toBe(true)
    expect(stepOf(finished)).toBeNull()
    expect(timeLeft(start(finished, at('10:00:00')), at('10:00:10'))).toBe(0)
    expect(next(finished)).toEqual(finished)
    expect(stepOf(back(finished))).toMatchObject({ speaker: 'B', stage: '1B' })
  })
})
