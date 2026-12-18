import { describe, expect, test } from 'vitest'

import { compareGrades, gradeOf, gradingSchema, tooShortVerdict, type Verdict } from './grade'

const letter = 'Sehr geehrte Frau Lorenz,\n\nich kann nicht  kommen, weil ich bin krank.\nSie hat „ja“ gesagt.\n\nMit freundlichen Grüßen\nAda'
const why = { english: 'Why.', german: 'Warum.' }
const judged = (level: string, quotes = ['ich kann nicht kommen']) => ({ level, quotes, reason: why })
const correction = (importance: string, quote = 'weil ich bin krank') => ({ better: `besser (${importance})`, importance, quote, why })

function answer(changes: Record<string, unknown> = {}) {
  return {
    aboutTask: true,
    communication: judged('B1'),
    correctness: judged('A2-good'),
    corrections: [correction('high')],
    task: judged('B1-good'),
    vocabulary: judged('A2'),
    ...changes,
  }
}
const accepts = (value: unknown) => gradingSchema(letter).safeParse(value).success

describe('what the AI answers about a letter', () => {
  test('has a level of the list, quotes and reasons for each criterion', () => {
    expect(accepts(answer())).toBe(true)
    expect(accepts(answer({ task: judged('B2') }))).toBe(false)
    expect(accepts(answer({ task: judged('4') }))).toBe(false)
    expect(accepts(answer({ task: undefined }))).toBe(false)
    expect(accepts(answer({ task: { ...judged('B1'), reason: { english: 'Why.', german: ' ' } } }))).toBe(false)
  })

  test('is refused when a quote is not in the letter', () => {
    expect(accepts(answer({ task: judged('B1', ['ich kann nicht kommen', 'ich komme gern']) }))).toBe(false)
    expect(accepts(answer({ corrections: [correction('high', 'weil ich krank bin')] }))).toBe(false)
    expect(accepts(answer({ task: judged('B1', [' ']) }))).toBe(false)
    expect(accepts(answer({ task: judged('B1', ['„']) }))).toBe(false)
  })

  test.each([
    ['white space', 'Frau Lorenz, ich kann nicht kommen'],
    ['quotation marks', 'Sie hat "ja" gesagt.'],
    ['umlauts in two characters', 'Mit freundlichen Grüßen'.normalize('NFD')],
  ])('may quote with other %s', (_what, quote) => {
    expect(accepts(answer({ task: judged('B1', [quote]) }))).toBe(true)
  })

  test.each([
    ['a piece of a word', 'ann nicht'],
    ['a word cut at its end', 'weil ich bin kran'],
    ['one word out of a sentence', 'krank'],
    ['one word of it with its full stop', 'krank.'],
  ])('may not quote %s', (_what, quote) => {
    expect(accepts(answer({ task: judged('B1', [quote]) }))).toBe(false)
  })

  test.each(['Ada', 'bin krank', 'weil ich bin krank.'])('may quote two words, or a whole line that is shorter: %s', (quote) => {
    expect(accepts(answer({ task: judged('B1', [quote]) }))).toBe(true)
  })

  test('needs no quote only where there is nothing to quote', () => {
    expect(accepts(answer({ task: judged('A1', []) }))).toBe(false)
    expect(accepts(answer({ task: judged('none', []) }))).toBe(true)
  })
})

const verdict = (changes = {}) => answer(changes) as Verdict

describe('the grade of a letter', () => {
  test('gets its points and its level from our own code', () => {
    const grade = gradeOf(verdict())
    expect(grade.criteria.map(({ criterion, level, points }) => [criterion, level, points])).toEqual([
      ['task', 'B1-good', 5],
      ['communication', 'B1', 4],
      ['correctness', 'A2-good', 3],
      ['vocabulary', 'A2', 2],
    ])
    expect(grade).toMatchObject({ level: 'A2', max: 20, points: 14, zero: null })
  })

  // The example tables of the exam's handbook: 4+4+4+3 is B1, 2+2+2+1 is A2.
  test.each([
    [['B1', 'B1', 'B1', 'A2-good'], 15, 'B1'],
    [['A2-good', 'B1', 'B1', 'A2-good'], 14, 'A2'],
    [['A2', 'A2', 'A2', 'A1'], 7, 'A2'],
    [['A2', 'A2', 'A1', 'A1'], 6, 'below-A2'],
    [['none', 'none', 'none', 'none'], 0, 'below-A2'],
  ])('%j are %i points: %s', ([task, communication, correctness, vocabulary], points, level) => {
    const grade = gradeOf(verdict({ communication: judged(communication), correctness: judged(correctness), task: judged(task), vocabulary: judged(vocabulary) }))
    expect([grade.points, grade.level]).toEqual([points, level])
  })

  test('is 0 everywhere when the letter is not about the task, whatever else the AI says', () => {
    const grade = gradeOf(verdict({ aboutTask: false }))
    expect(grade).toMatchObject({ level: 'below-A2', points: 0, zero: 'other-topic' })
    expect(grade.criteria.map(({ points }) => points)).toEqual([0, 0, 0, 0])
  })

  test('is 0 without asking an AI when there are too few words', () => {
    expect(gradeOf(tooShortVerdict)).toMatchObject({ corrections: [], criteria: [{ points: 0 }, { points: 0 }, { points: 0 }, { points: 0 }], level: 'below-A2', points: 0, zero: 'too-short' })
  })

  test('has the most important corrections first, and none that changes nothing', () => {
    const corrections = [correction('low'), correction('medium'), correction('high'), { ...correction('high'), better: 'weil  ich bin krank' }]
    expect(gradeOf(verdict({ corrections })).corrections.map(({ better }) => better)).toEqual(['besser (high)', 'besser (medium)', 'besser (low)'])
  })
})

describe('two versions of a letter', () => {
  test('are compared by criterion and in all', () => {
    const second = verdict({ correctness: judged('B1'), vocabulary: judged('A1') })
    expect(compareGrades(gradeOf(verdict()), gradeOf(second))).toEqual({
      criteria: [
        { change: 0, criterion: 'task', first: 5, second: 5 },
        { change: 0, criterion: 'communication', first: 4, second: 4 },
        { change: 1, criterion: 'correctness', first: 3, second: 4 },
        { change: -1, criterion: 'vocabulary', first: 2, second: 1 },
      ],
      change: 0,
    })
  })
})
