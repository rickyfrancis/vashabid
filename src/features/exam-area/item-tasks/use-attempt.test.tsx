// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import type { Changes } from './rules'
import type { AttemptReply } from './types'
import { useAttempt } from './use-attempt'

/** An open attempt whose server answers when the test says so. */
function open() {
  const asked: { changes: Changes; reply: () => void }[] = []
  const ask = vi.fn(
    (changes: Changes) =>
      new Promise<AttemptReply<never>>((resolve) => {
        asked.push({
          changes,
          reply: () => resolve({ answeredAt: Object.fromEntries(Object.entries(changes).map(([item, { at }]) => [item, at])), answers: Object.fromEntries(Object.entries(changes).map(([item, { answer }]) => [item, answer])), kind: 'open', msLeft: null, now: Date.now() }),
        })
      }),
  )
  const hook = renderHook(() => useAttempt<never>({ ask, kept: { answeredAt: {}, answers: {} }, msLeft: null, onResult: () => {}, onTimed: () => {} }))
  return { asked, hook }
}

describe('an answer given while the first request is still on its way (#170)', () => {
  test('is shown as being saved, goes when that request ends, and only then is it saved', async () => {
    const { asked, hook } = open()
    expect(asked).toHaveLength(1)

    await act(async () => hook.result.current.answer(1, 'a'))
    expect(hook.result.current.sending).toBe('saving')
    expect(asked).toHaveLength(1)

    await act(async () => asked[0].reply())
    expect(asked[1].changes).toMatchObject({ 1: { answer: 'a' } })
    expect(hook.result.current.sending).toBe('saving')

    await act(async () => asked[1].reply())
    expect(hook.result.current.sending).toBe('saved')
  })
})

describe('an answer that is more than a letter (#256)', () => {
  interface Boxes {
    answer: null | string
    filled: string[]
  }
  const same = (one: Boxes, other: Boxes) => JSON.stringify(one) === JSON.stringify(other)

  test('is saved once the server has one that is the same, though not the very object', async () => {
    const asked: Changes<Boxes>[] = []
    // As over the wire: what comes back is a copy.
    const ask = vi.fn(async (changes: Changes<Boxes>): Promise<AttemptReply<never, Boxes>> => {
      asked.push(changes)
      const copy = JSON.parse(JSON.stringify(changes)) as Changes<Boxes>
      return { answeredAt: Object.fromEntries(Object.entries(copy).map(([item, { at }]) => [item, at])), answers: Object.fromEntries(Object.entries(copy).map(([item, { answer }]) => [item, answer])), kind: 'open', msLeft: null, now: Date.now() }
    })
    const hook = renderHook(() => useAttempt<never, Boxes>({ ask, kept: { answeredAt: {}, answers: {} }, msLeft: null, onResult: () => {}, onTimed: () => {}, same }))
    await act(async () => {})

    await act(async () => hook.result.current.answer(3, { answer: 'b', filled: ['a'] }))
    expect(hook.result.current.answers).toEqual({ 3: { answer: 'b', filled: ['a'] } })
    expect(hook.result.current.sending).toBe('saved')
    expect(asked.at(-1)).toMatchObject({ 3: { answer: { answer: 'b', filled: ['a'] } } })
    const requests = asked.length
    await act(async () => {})
    expect(asked).toHaveLength(requests)
  })
})
