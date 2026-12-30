import { describe, expect, test } from 'vitest'

import { parseStart } from './input'
import { parseLetterTasks } from './letter-task'

/** An invented letter task. */
const task = { points: ['Warum Sie schreiben', 'Seit wann das so ist', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'], situation: 'Ihre Heizung ist kaputt. Schreiben Sie an die Hausverwaltung.' }
const other = { ...task, situation: 'Sie können nicht zum Kurs kommen. Schreiben Sie an Ihre Lehrerin.' }

describe('a letter task that was pasted', () => {
  test('is A alone, or A and B, each with the situation and its four points', () => {
    expect(parseLetterTasks([task])).toEqual([task])
    expect(parseLetterTasks([task, other])).toEqual([task, other])
    for (const sent of [[], [task, other, task], task, null, 'x']) expect(parseLetterTasks(sent)).toBeNull()
  })

  test('is taken as plain text: trimmed, markup left as it is typed, and nothing but the two fields', () => {
    const sent = { extra: 'x', points: ['  <b>eins</b> ', 'zwei', 'drei', 'vier\0'], situation: ' Hallo\n\nWelt ' }
    expect(parseLetterTasks([sent])).toEqual([{ points: ['<b>eins</b>', 'zwei', 'drei', 'vier\uFFFD'], situation: 'Hallo\n\nWelt' }])
  })

  test('is refused where a field is empty, too long, or there are not four points', () => {
    const points = (at: number, value: unknown) => task.points.map((point, index) => (index === at ? value : point))
    for (const wrong of [
      { ...task, situation: '  ' },
      { ...task, situation: 'x'.repeat(1001) },
      { ...task, points: points(3, '') },
      { ...task, points: points(0, 'x'.repeat(301)) },
      { ...task, points: points(1, 7) },
      { ...task, points: task.points.slice(1) },
      { ...task, points: [...task.points, 'noch einer'] },
    ]) {
      expect(parseLetterTasks([wrong])).toBeNull()
      expect(parseLetterTasks([task, wrong])).toBeNull()
    }
    expect(parseLetterTasks([{ points: points(0, 'x'.repeat(300)), situation: 'x'.repeat(1000) }])).not.toBeNull()
  })
})

describe('starting a sheet with Schreiben', () => {
  const sent = { entry: 'Musterbuch', name: 'Modelltest 1', parts: [] as string[] }
  const startOf = (more: Record<string, unknown>) => parseStart({ ...sent, ...more }, '2026-06-01')

  test('takes the letter task, also with no part of Hören or Lesen', () => {
    expect(startOf({ letter: [task] })).toMatchObject({ start: { clock: false, letter: [task], parts: [] } })
    expect(startOf({ letter: [task, other], parts: ['lesen-1'] })).toMatchObject({ start: { letter: [task, other], parts: ['lesen-1'] } })
    expect(startOf({ parts: ['lesen-1'] })).toMatchObject({ start: { letter: null, parts: ['lesen-1'] } })
  })

  test('says which is wrong: the letter task, or that nothing was picked', () => {
    expect(startOf({ letter: [{ ...task, situation: '' }] })).toEqual({ errors: { letter: true } })
    expect(startOf({ letter: [{ ...task, situation: '' }], parts: ['lesen-1'] })).toEqual({ errors: { letter: true } })
    expect(startOf({})).toEqual({ errors: { parts: true } })
  })

  test('has the exam clock only when asked for, and only where there is something it runs for', () => {
    expect(startOf({ clock: true, parts: ['lesen-1'] })).toMatchObject({ start: { clock: true } })
    expect(startOf({ clock: true, letter: [task] })).toMatchObject({ start: { clock: true } })
    expect(startOf({ clock: true, parts: ['hoeren-1'] })).toMatchObject({ start: { clock: false } })
    expect(startOf({ clock: 'yes', parts: ['lesen-1'] })).toMatchObject({ start: { clock: false } })
  })
})
