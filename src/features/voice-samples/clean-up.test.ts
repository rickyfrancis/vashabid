import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { cleanUpEveryHour } from './clean-up'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

test('the clean-up runs when the app starts and every hour after, also after one that failed', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const cleanUp = vi.fn(async () => {}).mockRejectedValueOnce(new Error('cannot connect to Postgres'))

  cleanUpEveryHour(cleanUp)
  await vi.advanceTimersByTimeAsync(0)
  expect(cleanUp).toHaveBeenCalledTimes(1)
  expect(log).toHaveBeenCalledTimes(1)

  await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
  expect(cleanUp).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
  expect(cleanUp).toHaveBeenCalledTimes(26)
})
