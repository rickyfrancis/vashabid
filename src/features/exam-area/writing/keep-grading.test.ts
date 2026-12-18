import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { keepGrading } from './keep-grading'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

test('letters that wait are looked for when the app starts and every minute after, and a long grade holds up nothing', async () => {
  const work = vi.fn(() => new Promise<void>(() => {}))
  keepGrading(work)
  expect(work).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  expect(work).toHaveBeenCalledTimes(11)
})
