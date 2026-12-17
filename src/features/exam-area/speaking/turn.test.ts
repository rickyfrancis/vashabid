import { expect, test } from 'vitest'

import type { SpeakingPart } from './run'
import { taskOfTheDay } from './turn'

const task = (id: number, part: SpeakingPart) => ({ id, part })
const all = [task(1, 'sprechen-1'), task(2, 'sprechen-1'), task(3, 'sprechen-2'), task(4, 'sprechen-3'), task(5, 'sprechen-3')]
const days = ['2026-06-01', '2026-06-02', '2026-06-03']

test('the parts take turns from day to day, each with its first task', () => {
  expect(new Set(days.map((day) => taskOfTheDay(all, day)?.id))).toEqual(new Set([1, 3, 4]))
  expect(taskOfTheDay(all, '2026-06-04')).toEqual(taskOfTheDay(all, '2026-06-01'))
})

test('a part without tasks passes its turn on', () => {
  expect(days.map((day) => taskOfTheDay([all[2]], day)?.id)).toEqual([3, 3, 3])
  expect(new Set(days.map((day) => taskOfTheDay(all.slice(0, 3), day)?.part))).toEqual(new Set(['sprechen-1', 'sprechen-2']))
})

test('without any task there is none', () => {
  expect(taskOfTheDay([], '2026-06-01')).toBeNull()
})

test('over the days on which speaking has the turn in a short plan, every part comes', () => {
  // The four things that share the rest of a plan take turns too, so speaking leads every fourth day.
  const every4th = ['2026-06-01', '2026-06-05', '2026-06-09']
  expect(new Set(every4th.map((day) => taskOfTheDay(all, day)?.part)).size).toBe(3)
})
