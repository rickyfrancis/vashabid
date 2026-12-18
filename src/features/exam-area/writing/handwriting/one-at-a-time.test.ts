// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { OneAtATime } from './one-at-a-time'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const later = () => {
  let done = () => {}
  const promise = new Promise<void>((resolve) => (done = resolve))
  return { done, promise }
}

test('runs one piece of work at a time, the next when the one before is done (review 1)', async () => {
  const gate = new OneAtATime(5_000)
  const first = later()
  const order: string[] = []
  const one = gate.run(async () => (order.push('one'), await first.promise, 1))
  const two = gate.run(async () => (order.push('two'), 2))
  await vi.advanceTimersByTimeAsync(100)
  expect(order).toEqual(['one'])
  first.done()
  expect(await one).toBe(1)
  expect(await two).toBe(2)
  expect(order).toEqual(['one', 'two'])
})

test('answers "busy" to work that waited too long, which then never runs; a failure does not block the next (review 1)', async () => {
  const gate = new OneAtATime(5_000)
  const first = later()
  const one = gate.run(async () => await first.promise)
  const ran = vi.fn()
  const two = gate.run(async () => ran())
  await vi.advanceTimersByTimeAsync(5_001)
  expect(await two).toBe('busy')
  first.done()
  await one
  expect(ran).not.toHaveBeenCalled()

  await expect(gate.run(async () => Promise.reject(new Error('broken')))).rejects.toThrow('broken')
  expect(await gate.run(async () => 3)).toBe(3)
})

test('work after one that gave up still waits for the one that runs (review 1)', async () => {
  const gate = new OneAtATime(5_000)
  const first = later()
  const order: string[] = []
  const one = gate.run(async () => (await first.promise, order.push('one')))
  const two = gate.run(async () => order.push('two'))
  await vi.advanceTimersByTimeAsync(4_000)
  const three = gate.run(async () => order.push('three'))
  await vi.advanceTimersByTimeAsync(1_500)
  expect(await two).toBe('busy')
  expect(order).toEqual([])
  first.done()
  await one
  await three
  expect(order).toEqual(['one', 'three'])
})

test('frees its turn after work that takes too long: that work answers "busy", the next runs (fix 2)', async () => {
  const gate = new OneAtATime(5_000, 30_000)
  const stuck = gate.run(() => new Promise<number>(() => {}))
  await vi.advanceTimersByTimeAsync(30_001)
  expect(await stuck).toBe('busy')
  expect(await gate.run(async () => 2)).toBe(2)
})

test('answers what work brings in time, also after another took too long (fix 2)', async () => {
  const gate = new OneAtATime(60_000, 30_000)
  const stuck = gate.run(() => new Promise<number>(() => {}))
  const next = gate.run(async () => 2)
  await vi.advanceTimersByTimeAsync(30_001)
  expect([await stuck, await next]).toEqual(['busy', 2])
})
