// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'
import { z } from 'zod'

import { FakeProvider } from './fake/adapter'
import { askStructured, newSpent, OverBudget } from './offline'
import { toProviderRequest } from './request'

let provider: FakeProvider
let queue: { again?: { afterMs?: number }; outcome: 'answered' | 'busy' | 'wrong-key'; text?: string }[]
beforeEach(() => {
  provider = new FakeProvider()
  queue = []
  Object.defineProperty(provider, 'next', { get: () => queue.shift() ?? { outcome: 'answered', text: '{}' } })
})

const PATIENCE = 1_000
const schema = z.object({ n: z.number() })
const prepare = () => provider.prepare(toProviderRequest({ data: [{ name: 'a', text: 'b' }], instructions: 'Do it.', purpose: 'grading', schema }))

test('answers with the value, and counts the cost and the tokens', async () => {
  queue = [{ outcome: 'answered', text: '{"n":3}' }]
  const spent = newSpent()
  const result = await askStructured(prepare, schema, spent, PATIENCE)
  expect(result).toEqual({ kind: 'answered', value: { n: 3 } })
  expect(spent.costUsd).toBeGreaterThan(0)
  expect(spent.tokens.output).toBeGreaterThan(0)
})

test('asks once more for an answer of the wrong form, and then names why there is none', async () => {
  queue = [{ outcome: 'answered', text: '{"n":"x"}' }, { outcome: 'answered', text: 'not json' }]
  expect(await askStructured(prepare, schema, newSpent(), PATIENCE)).toEqual({ kind: 'invalid-answer' })
  queue = [{ outcome: 'answered', text: '{"n":"x"}' }, { outcome: 'answered', text: '{"n":1}' }]
  expect(await askStructured(prepare, schema, newSpent(), PATIENCE)).toEqual({ kind: 'answered', value: { n: 1 } })
})

test('sends again what the provider did nothing with, up to three times', async () => {
  queue = [{ again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }, { outcome: 'answered', text: '{"n":2}' }]
  expect(await askStructured(prepare, schema, newSpent(), PATIENCE)).toEqual({ kind: 'answered', value: { n: 2 } })
  queue = [{ again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }]
  expect(await askStructured(prepare, schema, newSpent(), PATIENCE)).toEqual({ kind: 'busy' })
})

test('gives up for good when the key is wrong', async () => {
  queue = [{ outcome: 'wrong-key' }]
  await expect(askStructured(prepare, schema, newSpent(), PATIENCE)).rejects.toThrow('wrong-key')
})

test('stops before a request whose highest cost could pass the limit, counting what the answers cost so far', async () => {
  const { maxCostUsd } = prepare()
  queue = [{ outcome: 'answered', text: '{"n":1}' }, { outcome: 'answered', text: '{"n":1}' }]
  const probe = newSpent()
  await askStructured(prepare, schema, probe, PATIENCE)
  const each = probe.costUsd
  // Room for two answers and almost one more highest cost.
  const spent = newSpent(2 * each + maxCostUsd * 0.9)
  queue = [{ outcome: 'answered', text: '{"n":1}' }, { outcome: 'answered', text: '{"n":1}' }]
  await askStructured(prepare, schema, spent, PATIENCE)
  await askStructured(prepare, schema, spent, PATIENCE)
  expect(spent.costUsd).toBeCloseTo(2 * each)
  queue = [{ outcome: 'answered', text: '{"n":1}' }]
  await expect(askStructured(prepare, schema, spent, PATIENCE)).rejects.toBeInstanceOf(OverBudget)
  expect(queue).toHaveLength(1)
})

test('does not count a request that was sent again because the provider was busy as more than the cost it had', async () => {
  const { maxCostUsd } = prepare()
  queue = [{ again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }, { outcome: 'answered', text: '{"n":2}' }]
  // Room for one request at its highest cost: busy answers cost nothing, so the sendings after them fit too.
  const result = await askStructured(prepare, schema, newSpent(maxCostUsd * 1.1), PATIENCE)
  expect(result).toEqual({ kind: 'answered', value: { n: 2 } })
})

test('gives each request the time that the caller says', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  queue = [{ outcome: 'answered', text: '{"n":1}' }]
  await askStructured(prepare, schema, newSpent(), 777_000)
  expect(timeout).toHaveBeenCalledWith(777_000)
  timeout.mockRestore()
})

test('waits at most a minute for a provider that asks for longer', async () => {
  vi.useFakeTimers()
  try {
    queue = [{ again: { afterMs: 600_000 }, outcome: 'busy' }, { outcome: 'answered', text: '{"n":1}' }]
    const asked = askStructured(prepare, schema, newSpent(), PATIENCE)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await asked).toEqual({ kind: 'answered', value: { n: 1 } })
  } finally {
    vi.useRealTimers()
  }
})
