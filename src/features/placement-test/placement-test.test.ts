import { describe, expect, test } from 'vitest'

import { nextPlacementStep, type PlacementAnswer, type PlacementBatch } from './placement-test'

/** Wörter's list: 151 batches, the last with 33 words. */
const fullList: PlacementBatch[] = Array.from({ length: 151 }, (_, index) => ({
  askable: index === 150 ? 20 : 80,
  batch: index + 1,
  words: index === 150 ? 33 : 100,
}))

type SimulatedLearner = (batch: number) => boolean

/** Answers as the learner would until the test suggests a batch. */
function takeTest(batches: PlacementBatch[], answersRight: SimulatedLearner) {
  const answers: PlacementAnswer[] = []
  for (;;) {
    const step = nextPlacementStep({ answers, batches })
    if (step.kind === 'suggest') return { questions: answers.length, ...step }
    if (step.kind === 'invalid') throw new Error('the test refused its own questions')
    answers.push({ batch: step.batch, right: answersRight(step.batch) })
    if (answers.length > 100) throw new Error('the test never ends')
  }
}

/** Knows every word of batches 1 to `known`, and says "I don't know" otherwise. */
const knowsUpTo =
  (known: number): SimulatedLearner =>
  (batch) =>
    batch <= known

describe('a learner who knows exactly the words of batches 1 to N', () => {
  test('gets a suggestion no higher than N+1 and at most three batches below it, for every N', () => {
    for (let known = 0; known <= 151; known++) {
      const { batch } = takeTest(fullList, knowsUpTo(known))
      expect(batch, `knows 1–${known}`).toBeLessThanOrEqual(known + 1)
      expect(batch, `knows 1–${known}`).toBeGreaterThanOrEqual(known + 1 - 3)
    }
  })
})

test('who knows nothing gets batch 1, who knows everything the last batch', () => {
  expect(takeTest(fullList, knowsUpTo(0)).batch).toBe(1)
  expect(takeTest(fullList, knowsUpTo(151)).batch).toBe(151)
})

/** The same numbers on every run: a small seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Never says "I don't know": of four options, one in four guesses is right. */
const guessesBeyond =
  (known: number, random: () => number): SimulatedLearner =>
  (batch) =>
    batch <= known || random() < 0.25

describe('a learner who guesses instead of saying "I don\'t know"', () => {
  const SEEDS = 40
  const tooHigh: number[] = []
  let questions = 0
  for (let known = 0; known <= 151; known++) {
    for (let seed = 0; seed < SEEDS; seed++) {
      const result = takeTest(fullList, guessesBeyond(known, seeded(known * 1000 + seed)))
      tooHigh.push(result.batch - (known + 1))
      questions = Math.max(questions, result.questions)
    }
  }
  const share = (batches: number) => tooHigh.filter((by) => by > batches).length / tooHigh.length

  test('lands more than three batches above N+1 in under 1 % of tests, more than ten in under 0.2 %', () => {
    expect(share(3)).toBeLessThan(0.01)
    expect(share(10)).toBeLessThan(0.002)
  })

  test('is never asked more than 30 questions', () => {
    expect(questions).toBeLessThanOrEqual(30)
  })
})

describe('stopping early', () => {
  const stop = (answers: PlacementAnswer[]) =>
    nextPlacementStep({ answers, batches: fullList, stopped: true })

  test('before any answer gives batch 1, with no words before it', () => {
    expect(stop([])).toEqual({ batch: 1, kind: 'suggest', wordsBefore: 0 })
  })

  test('after a passed group gives the batch after it, and the number of words before that', () => {
    const first = nextPlacementStep({ answers: [], batches: fullList })
    const asked = first.kind === 'ask' ? first.batch : 0
    expect(asked).toBeGreaterThan(1)

    const passed = Array.from({ length: 4 }, () => ({ batch: asked, right: true }))
    expect(stop(passed)).toEqual({ batch: asked + 1, kind: 'suggest', wordsBefore: asked * 100 })
    // A group that is not finished decides nothing.
    expect(stop(passed.slice(0, 3))).toEqual({ batch: 1, kind: 'suggest', wordsBefore: 0 })
  })
})

describe('a short word list, like the seed fixture', () => {
  const list = (...askable: number[]): PlacementBatch[] =>
    askable.map((count, index) => ({ askable: count, batch: index + 1, words: count + 1 }))

  test('a batch is never asked more words than it has, and every learner still lands right', () => {
    const batches = list(100, 3, 4, 1, 0, 1, 1)
    for (let known = 0; known <= 7; known++) {
      const asked = new Map<number, number>()
      const { batch } = takeTest(batches, (number) => {
        asked.set(number, (asked.get(number) ?? 0) + 1)
        return number <= known
      })
      for (const [number, count] of asked) {
        expect(count, `batch ${number}`).toBeLessThanOrEqual(batches[number - 1].askable)
      }
      expect(batch, `knows 1–${known}`).toBeLessThanOrEqual(known + 1)
      expect(batch, `knows 1–${known}`).toBeGreaterThanOrEqual(Math.min(known, 7) - 1)
    }
    expect(takeTest(batches, knowsUpTo(7)).batch).toBe(7)
  })

  test('with a single batch, or none, there is nothing to ask: batch 1', () => {
    const suggestion = { batch: 1, kind: 'suggest', wordsBefore: 0 }
    expect(nextPlacementStep({ answers: [], batches: list(100) })).toEqual(suggestion)
    expect(nextPlacementStep({ answers: [], batches: [] })).toEqual(suggestion)
  })
})

describe('answers the test could not have led to', () => {
  const step = (answers: PlacementAnswer[]) => nextPlacementStep({ answers, batches: fullList, stopped: true })
  const { batch: first } = nextPlacementStep({ answers: [], batches: fullList }) as { batch: number }

  test('about another batch than the one asked are refused', () => {
    expect(step([{ batch: 150, right: true }])).toEqual({ kind: 'invalid' })
    expect(step([{ batch: first, right: true }, { batch: 150, right: true }])).toEqual({ kind: 'invalid' })
  })

  test('that go on after the end are refused', () => {
    const answers: PlacementAnswer[] = []
    for (;;) {
      const next = nextPlacementStep({ answers, batches: fullList })
      if (next.kind !== 'ask') break
      answers.push({ batch: next.batch, right: next.batch <= 20 })
    }
    expect(step(answers).kind).toBe('suggest')
    expect(step([...answers, { batch: 1, right: true }])).toEqual({ kind: 'invalid' })
  })
})
