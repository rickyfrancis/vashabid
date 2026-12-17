import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { emptyPlan } from './letter'
import { LetterKeeper } from './letter-keeper'
import { Refused } from './requests'
import type { SaveResult, SentLetter } from './types'

const plan = emptyPlan()
const draft = { failure: null, grade: null, id: 7, plan, revision: 'r0', state: 'draft' as const, text: '' }
const save = vi.fn<(sent: SentLetter) => Promise<SaveResult>>()
const load = vi.fn()
const keepers: LetterKeeper[] = []

function open(from = draft) {
  const keeper = new LetterKeeper(from, { load, save })
  keeper.start()
  keepers.push(keeper)
  return keeper
}
const write = (keeper: LetterKeeper, text: string) => keeper.change({ plan, text })
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const sentTexts = () => save.mock.calls.map(([{ letter }]) => letter.text)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  save.mockReset().mockResolvedValue({ kind: 'saved' })
  load.mockReset()
})
afterEach(() => {
  keepers.splice(0).forEach((keeper) => keeper.stop())
  vi.useRealTimers()
})

describe('keeping a letter while it is written', () => {
  test('saves soon after the last key, with the revision it builds on', async () => {
    const keeper = open()
    write(keeper, 'Sehr')
    await pass(500)
    write(keeper, 'Sehr geehrte')
    expect(keeper.state.status).toBe('unsaved')
    await pass(2_000)
    expect(sentTexts()).toEqual(['Sehr geehrte'])
    expect(save.mock.calls[0][0]).toMatchObject({ id: 7, known: ['r0'] })
    expect(keeper.state.status).toBe('saved')

    write(keeper, 'Sehr geehrte Frau')
    await pass(2_000)
    expect(save.mock.calls[1][0].known).toEqual([save.mock.calls[0][0].revision])
  })

  test('keeps on writing while it saves, one request after the other', async () => {
    let answer: (result: SaveResult) => void = () => {}
    save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const keeper = open()
    write(keeper, 'a')
    await pass(2_000)
    write(keeper, 'ab')
    await pass(5_000)
    expect(sentTexts()).toEqual(['a'])
    answer({ kind: 'saved' })
    await pass(2_000)
    expect(sentTexts()).toEqual(['a', 'ab'])
    expect(keeper.state).toMatchObject({ letter: { text: 'ab' }, status: 'saved' })
  })

  test('without a connection keeps the text, says so, and tries again by itself', async () => {
    save.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const keeper = open()
    write(keeper, 'offline')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'offline' }, status: 'offline' })
    await pass(10_000)
    expect(keeper.state.status).toBe('saved')
    // The first may have arrived all the same, only its answer did not.
    expect(save.mock.calls[1][0].known).toEqual(['r0', save.mock.calls[0][0].revision])
  })

  test('tries at once when the connection is back', async () => {
    save.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    write(open(), 'x')
    await pass(2_000)
    window.dispatchEvent(new Event('online'))
    await pass(0)
    expect(save).toHaveBeenCalledTimes(2)
  })

  test.each(['signed-out', 'switched-off'] as const)('%s: keeps the text and waits for the learner to come back', async (why) => {
    save.mockRejectedValueOnce(new Refused(why))
    const keeper = open()
    write(keeper, 'x')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'x' }, status: why })
    expect(localStorage).toHaveLength(1)
    await pass(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('focus'))
    await pass(0)
    expect(keeper.state.status).toBe('saved')
  })

  test('a page that is loaded again has what could not be saved, and nothing stays in the browser once it is', async () => {
    save.mockRejectedValue(new TypeError('Failed to fetch'))
    const before = open()
    write(before, 'not yet saved')
    await pass(2_000)
    before.stop()
    expect(localStorage).toHaveLength(1)

    save.mockReset().mockResolvedValue({ kind: 'saved' })
    const after = open()
    expect(after.state.letter.text).toBe('not yet saved')
    await pass(2_000)
    expect(after.state.status).toBe('saved')
    expect(localStorage).toHaveLength(0)
  })

  test('works in a browser that lets nothing be stored', async () => {
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'SecurityError')
    })
    const keeper = open()
    write(keeper, 'x')
    await pass(2_000)
    expect(keeper.state.status).toBe('saved')
    refused.mockRestore()
  })

  describe('that another window has changed', () => {
    const elsewhere = { ...draft, revision: 'x9', text: 'from the other window' }
    async function conflict() {
      save.mockResolvedValueOnce({ kind: 'other-copy' })
      load.mockResolvedValue(elsewhere)
      const keeper = open()
      write(keeper, 'mine')
      await pass(2_000)
      expect(keeper.state).toMatchObject({ letter: { text: 'mine' }, status: 'other-copy' })
      await pass(60_000)
      expect(save).toHaveBeenCalledTimes(1)
      return keeper
    }

    test('can go on with the text of that window', async () => {
      const keeper = await conflict()
      await keeper.takeOther()
      expect(keeper.state).toMatchObject({ letter: { text: 'from the other window' }, status: 'saved' })
      expect(localStorage).toHaveLength(0)
    })

    test('can go on with the text of this one', async () => {
      const keeper = await conflict()
      await keeper.keepMine()
      await pass(0)
      expect(save.mock.calls[1][0]).toMatchObject({ known: ['x9'], letter: { text: 'mine' } })
      expect(keeper.state.status).toBe('saved')
    })
  })

  test('says when the letter has been handed in elsewhere', async () => {
    save.mockResolvedValue({ kind: 'closed' })
    const keeper = open()
    write(keeper, 'x')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'x' }, status: 'closed' })
  })

  test('keeps the text in view when it was handed in elsewhere before', async () => {
    const keeper = open()
    write(keeper, 'too late')
    expect(await keeper.send(vi.fn().mockResolvedValue({ kind: 'closed' }))).toEqual({ kind: 'closed' })
    expect(keeper.state).toMatchObject({ letter: { text: 'too late' }, status: 'closed' })
  })

  test('hands in what is written now, after the request that is on its way', async () => {
    const keeper = open()
    write(keeper, 'the end')
    const handIn = vi.fn().mockResolvedValue({ kind: 'handed-in' })
    expect(await keeper.send(handIn)).toEqual({ kind: 'handed-in' })
    expect(handIn.mock.calls[0][0]).toMatchObject({ id: 7, known: ['r0'], letter: { text: 'the end' } })
    await pass(60_000)
    expect(save).not.toHaveBeenCalled()
  })
})
