import { describe, expect, test } from 'vitest'

import { examParts, examPartKeys } from '@/features/exam/parts'
import { listeningItems } from '../item-tasks/rules'
import { acceptedLetters, questionOf, sheetParts, sheetQuestions } from './table'

const numbersOf = (part: string) => sheetQuestions.filter((question) => question.part === part).map(({ number }) => number)

describe('the answer sheet’s table', () => {
  test('numbers the 45 questions from 1 to 45, in the Teile of the printed sheet', () => {
    expect(sheetQuestions.map(({ number }) => number)).toEqual(Array.from({ length: 45 }, (_, index) => index + 1))
    expect(sheetParts.map((part) => [part, numbersOf(part)[0], numbersOf(part).at(-1)])).toEqual([
      ['hoeren-1', 1, 4],
      ['hoeren-2', 5, 9],
      ['hoeren-3', 10, 17],
      ['hoeren-4', 18, 20],
      ['lesen-1', 21, 25],
      ['lesen-2', 26, 30],
      ['lesen-3', 31, 36],
      ['lesen-4', 37, 39],
      ['lesen-5', 40, 45],
    ])
  })

  test('has every Teil of Hören and Lesen of the exam, with as many questions as a practice exam has items there', () => {
    expect(sheetParts).toEqual(examPartKeys.filter((part) => examParts[part].area === 'hoeren-lesen'))
    // Items of one task, as the exam's tasks are built.
    const itemsOfATask: Record<string, number> = { ...listeningItems, 'lesen-1': 5, 'lesen-2': 5, 'lesen-3': 2, 'lesen-4': 3, 'lesen-5': 6 }
    for (const part of sheetParts) expect(numbersOf(part), part).toHaveLength(examParts[part].tasksPerForm * itemsOfATask[part])
    expect(sheetQuestions.every(({ area, part, teil }) => part === `${area}-${teil}`)).toBe(true)
  })

  test('has a b c, richtig and falsch, a to f and a to h with x where the printed sheet has them', () => {
    const boxes = (number: number) => questionOf(number)!.letters.join(' ')
    expect([1, 5, 9].map(boxes)).toEqual(['a b c', 'a b c', 'a b c'])
    // Hören 3 and Lesen 3 alternate.
    expect([10, 11, 16, 17].map(boxes)).toEqual(['richtig falsch', 'a b c', 'richtig falsch', 'a b c'])
    expect([31, 32, 35, 36].map(boxes)).toEqual(['richtig falsch', 'a b c', 'richtig falsch', 'a b c'])
    expect([18, 20].map(boxes)).toEqual(['a b c d e f', 'a b c d e f'])
    expect([26, 30].map(boxes)).toEqual(['a b c d e f g h x', 'a b c d e f g h x'])
    expect([37, 39, 40, 45].map(boxes)).toEqual(['richtig falsch', 'richtig falsch', 'a b c', 'a b c'])
    expect(acceptedLetters(26)).toContain('x')
  })

  test('has no question beside 1 to 45', () => {
    expect([0, 46, 1.5, Number.NaN].map(questionOf)).toEqual([null, null, null, null])
    expect(acceptedLetters(46)).toEqual([])
  })
})
