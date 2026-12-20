// @vitest-environment node
import { beforeEach, expect, test } from 'vitest'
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

const schema = z.object({ n: z.number() })
const prepare = () => provider.prepare(toProviderRequest({ data: [{ name: 'a', text: 'b' }], instructions: 'Do it.', purpose: 'grading', schema }))

test('answers with the value, and counts the cost and the tokens', async () => {
  queue = [{ outcome: 'answered', text: '{"n":3}' }]
  const spent = newSpent()
  const result = await askStructured(prepare, schema, spent)
  expect(result).toEqual({ kind: 'answered', value: { n: 3 } })
  expect(spent.costUsd).toBeGreaterThan(0)
  expect(spent.tokens.output).toBeGreaterThan(0)
})

test('asks once more for an answer of the wrong form, and then names why there is none', async () => {
  queue = [{ outcome: 'answered', text: '{"n":"x"}' }, { outcome: 'answered', text: 'not json' }]
  expect(await askStructured(prepare, schema, newSpent())).toEqual({ kind: 'invalid-answer' })
  queue = [{ outcome: 'answered', text: '{"n":"x"}' }, { outcome: 'answered', text: '{"n":1}' }]
  expect(await askStructured(prepare, schema, newSpent())).toEqual({ kind: 'answered', value: { n: 1 } })
})

test('sends again what the provider did nothing with, up to three times', async () => {
  queue = [{ again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }, { outcome: 'answered', text: '{"n":2}' }]
  expect(await askStructured(prepare, schema, newSpent())).toEqual({ kind: 'answered', value: { n: 2 } })
  queue = [{ again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }, { again: { afterMs: 0 }, outcome: 'busy' }]
  expect(await askStructured(prepare, schema, newSpent())).toEqual({ kind: 'busy' })
})

test('gives up for good when the key is wrong', async () => {
  queue = [{ outcome: 'wrong-key' }]
  await expect(askStructured(prepare, schema, newSpent())).rejects.toThrow('wrong-key')
})

test('stops before a request that would pass the limit, counting the highest cost of what was sent', async () => {
  const { maxCostUsd } = prepare()
  const spent = newSpent(maxCostUsd * 2.5)
  queue = [{ outcome: 'answered', text: '{"n":1}' }, { outcome: 'answered', text: '{"n":1}' }]
  await askStructured(prepare, schema, spent)
  await askStructured(prepare, schema, spent)
  expect(spent.reservedUsd).toBeCloseTo(maxCostUsd * 2)
  await expect(askStructured(prepare, schema, spent)).rejects.toBeInstanceOf(OverBudget)
  expect(queue).toEqual([])
  expect(spent.reservedUsd).toBeCloseTo(maxCostUsd * 2)
})
