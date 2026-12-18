import { describe, expect, test } from 'vitest'

import { examPartKeys, examParts, type ExamPart } from '@/features/exam/parts'
import { listeningItems } from '../item-tasks/rules'
import { ALONE_MAX, aloneTasks, alonePoints, hoerenRun, nextSection, numberedItems, sectionMs, spokenPartMax } from './rules'

/** A whole form's tasks as the rules see them: the part and how many items, every part with its full number. */
const itemsOf: Record<ExamPart, number> = {
  'hoeren-1': 1,
  'hoeren-2': 1,
  'hoeren-3': 2,
  'hoeren-4': 3,
  'lesen-1': 5,
  'lesen-2': 5,
  'lesen-3': 2,
  'lesen-4': 3,
  'lesen-5': 6,
  schreiben: 0,
  'sprechen-1': 0,
  'sprechen-2': 0,
  'sprechen-3': 0,
}
const wholeForm = examPartKeys.flatMap((part) => Array.from({ length: examParts[part].tasksPerForm }, () => ({ items: itemsOf[part], part })))
const withIds = (tasks: { items: number; part: ExamPart }[]) => tasks.map((task, index) => ({ ...task, id: 100 + index }))
const minutes = (count: number) => count * 60_000

describe('the sections of a mock exam', () => {
  test('a whole form has 45 items, numbered as on the answer sheet: Hören 1 to 20, then Lesen 21 to 45', () => {
    const numbered = numberedItems(withIds(wholeForm))

    expect(numbered).toHaveLength(45)
    expect(numbered.slice(0, 3)).toEqual([
      { index: 0, number: 1, task: 100 },
      { index: 0, number: 2, task: 101 },
      { index: 0, number: 3, task: 102 },
    ])
    expect(numbered.filter(({ number }) => number <= 20).every(({ task }) => task < 114)).toBe(true)
    // Lesen 1 is the 15th task and has five items.
    expect(numbered.slice(20, 25)).toEqual([0, 1, 2, 3, 4].map((index) => ({ index, number: 21 + index, task: 114 })))
  })

  test('Lesen takes 45 minutes and Schreiben 30 for a whole form; a shorter form has the minutes of its tasks', () => {
    expect(sectionMs('lesen', withIds(wholeForm), new Map(), 1)).toBe(minutes(45))
    expect(sectionMs('schreiben', withIds(wholeForm), new Map(), 1)).toBe(minutes(30))
    expect(sectionMs('lesen', withIds([{ items: 5, part: 'lesen-1' }, { items: 6, part: 'lesen-5' }]), new Map(), 1)).toBe(minutes(16))
  })

  test('Hören takes 25 minutes when its recordings leave time to spare, and longer when they need it', () => {
    const tasks = withIds(wholeForm)
    const short = new Map(tasks.filter(({ part }) => part.startsWith('hoeren')).map(({ id }) => [id, 30]))
    const long = new Map([...short].map(([id]) => [id, 120]))
    const reading = 20 * (10_000 + 10_000)

    expect(sectionMs('hoeren', tasks, short, 1)).toBe(minutes(25))
    expect(sectionMs('hoeren', tasks, long, 1)).toBe(14 * 120_000 + reading)
  })

  test('a shortened clock shortens the times to read and answer and the minutes, never a recording', () => {
    const tasks = withIds(wholeForm)
    const recordings = new Map(tasks.filter(({ part }) => part.startsWith('hoeren')).map(({ id }) => [id, 30]))

    expect(sectionMs('lesen', tasks, recordings, 0.1)).toBe(minutes(4.5))
    expect(sectionMs('schreiben', tasks, recordings, 0.1)).toBe(minutes(3))
    expect(sectionMs('hoeren', tasks, recordings, 0.01)).toBe(14 * 30_000 + 20 * 200)
  })

  test('the recordings of Hören in order, each with its time to read before and to answer after', () => {
    const tasks = withIds([{ items: 1, part: 'hoeren-1' }, { items: 3, part: 'hoeren-4' }, { items: 5, part: 'lesen-1' }])

    expect(hoerenRun(tasks, new Map([[100, 20.5], [101, 61]]), 1)).toEqual([
      { answeringMs: 10_000, readingMs: 10_000, recordingMs: 20_500, task: 100 },
      { answeringMs: 30_000, readingMs: 30_000, recordingMs: 61_000, task: 101 },
    ])
    expect(listeningItems['hoeren-4']).toBe(3)
  })

  test('the sections follow each other once, and none comes back', () => {
    expect(nextSection('hoeren')).toBe('lesen')
    expect(nextSection('lesen')).toBe('schreiben')
    expect(nextSection('schreiben')).toBeNull()
  })
})

describe('Sprechen alone (#151)', () => {
  test('is the first task of part 1 and the first of part 2, which is A\'s: B\'s photo and part 3 need a partner', () => {
    const tasks = [{ id: 7, part: 'lesen-1' }, { id: 3, part: 'sprechen-2' }, { id: 9, part: 'sprechen-1' }, { id: 2, part: 'sprechen-2' }, { id: 5, part: 'sprechen-3' }]
    expect(aloneTasks(tasks)).toEqual([{ id: 9, part: 'sprechen-1' }, { id: 3, part: 'sprechen-2' }])
    expect(aloneTasks([{ id: 9, part: 'sprechen-3' }])).toEqual([])
  })

  test('has at most the points an AI can give from a transcript: 70 of 100, without part 3 and pronunciation', () => {
    expect(spokenPartMax).toEqual({ 'sprechen-1': 50, 'sprechen-2': 60 })
    expect(ALONE_MAX).toBe(70)
  })

  test('counts the tasks of both parts, and the language once: the mean of the two parts, down to half a point', () => {
    const one = [{ criterion: '1A', points: 5 }, { criterion: '1B', points: 4 }, { criterion: 'fluency', points: 8 }, { criterion: 'correctness', points: 9 }, { criterion: 'vocabulary', points: 12 }]
    const two = [{ criterion: '2A', points: 7.5 }, { criterion: '2B', points: 10 }, { criterion: 'fluency', points: 6 }, { criterion: 'correctness', points: 12 }, { criterion: 'vocabulary', points: 9 }]
    // 5 + 4 + 7.5 + 10, then fluency 7, correctness 10.5, vocabulary 10.5.
    expect(alonePoints([one, two])).toBe(54.5)
    const uneven = [{ criterion: '2A', points: 10 }, { criterion: '2B', points: 10 }, { criterion: 'fluency', points: 7.5 }, { criterion: 'correctness', points: 9 }, { criterion: 'vocabulary', points: 12 }]
    // Fluency (8 + 7.5) / 2 = 7.75, down to 7.5.
    expect(alonePoints([one, uneven])).toBe(5 + 4 + 10 + 10 + 7.5 + 9 + 12)
  })
})
