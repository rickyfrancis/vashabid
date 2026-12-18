import { expect, test, vi } from 'vitest'

import { makeListWordIdsCache } from './list-word-ids-cache'

/**
 * The exam path's list words, read once a minute at most (#145): every review action needs them, and they change only
 * with an import.
 */
test('loads the list word ids once within its life, again after it and after being forgotten', async () => {
  const cache = makeListWordIdsCache(60_000)
  const load = vi.fn(async () => [3, 4, 5])

  expect(await cache.get(load, 0)).toEqual([3, 4, 5])
  expect(await cache.get(load, 59_999)).toEqual([3, 4, 5])
  expect(load).toHaveBeenCalledTimes(1)

  expect(await cache.get(load, 60_000)).toEqual([3, 4, 5])
  expect(load).toHaveBeenCalledTimes(2)

  cache.forget()
  await cache.get(load, 60_001)
  expect(load).toHaveBeenCalledTimes(3)
})

test('two asking at once share one load, and a failed load is not kept', async () => {
  const cache = makeListWordIdsCache(60_000)
  const failing = vi.fn(async (): Promise<number[]> => {
    throw new Error('no database')
  })
  await expect(cache.get(failing, 0)).rejects.toThrow('no database')

  const load = vi.fn(async () => [7])
  expect(await Promise.all([cache.get(load, 1), cache.get(load, 2)])).toEqual([[7], [7]])
  expect(load).toHaveBeenCalledTimes(1)
})
