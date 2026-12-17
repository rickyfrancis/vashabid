import { expect, test } from 'vitest'

import { inPractiseOrder } from './order'

const task = (id: number) => ({ id, part: 'sprechen-2', topic: 'einkaufen' }) as const

test('tasks not done yet come first, then the one done longest ago', () => {
  const ordered = inPractiseOrder(
    [task(1), task(2), task(3), task(4)],
    [
      { day: '2026-06-03', task: 1 },
      { day: '2026-06-01', task: 1 },
      { day: '2026-06-02', task: 3 },
    ],
  )

  expect(ordered.map(({ id, timesDone }) => [id, timesDone])).toEqual([[2, 0], [4, 0], [3, 1], [1, 2]])
})
