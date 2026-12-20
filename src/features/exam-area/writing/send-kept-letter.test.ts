import { beforeEach, describe, expect, test, vi } from 'vitest'

import { emptyPlan } from './letter'
import { letterBackup } from './letter-backup'
import { Refused } from './requests'
import { sendKeptLetter } from './send-kept-letter'
import type { LetterView, SentLetter, WritingView } from './types'

const plan = emptyPlan()
const draft: LetterView = { failure: null, grade: null, handwriting: null, id: 7, personPoints: null, plan, practice: [], revision: 'r0', savedAt: 0, state: 'draft', text: '', version: 1 }
const WINDOW = 'aaaaaaaaaaaaaaaa'
const place = { account: 5, id: 7, task: 9 }
const keptHere = (base = 'r0') => letterBackup.keep({ account: 5, id: 7, window: WINDOW }, { base, builtOn: {}, letter: { plan, text: 'Typed offline' }, revision: `${WINDOW}-1`, task: 9 })

function server(letter: LetterView = draft) {
  return {
    handIn: vi.fn(),
    load: vi.fn(async () => ({ first: { ...letter }, second: null }) as WritingView),
    save: vi.fn(async (_sent: SentLetter) => ({ kind: 'saved' as const })),
  }
}

beforeEach(() => localStorage.clear())

describe('a letter the page could not send, sent from anywhere in the app (#169)', () => {
  test('is saved by the letter keeper, on the revision it went on from, and nothing stays in the browser', async () => {
    keptHere()
    const there = server()

    expect(await sendKeptLetter(place, there)).toBe('sent')
    expect(there.save).toHaveBeenCalledExactlyOnceWith({ base: 'r0', id: 7, letter: { plan, text: 'Typed offline' }, revision: `${WINDOW}-1` })
    expect(letterBackup.find(5, { id: 7 })).toEqual([])
  })

  test('counts as sent when the page itself has saved it already', async () => {
    const there = server()

    expect(await sendKeptLetter(place, there)).toBe('sent')
    expect(there.load).not.toHaveBeenCalled()
  })

  test('waits without a connection, and while somebody else or nobody is signed in', async () => {
    keptHere()
    const offline = server()
    offline.load.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await sendKeptLetter(place, offline)).toBe('retry')
    const lost = server()
    lost.save.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await sendKeptLetter(place, lost)).toBe('retry')
    const other = server()
    other.load.mockRejectedValue(new Refused('other-account'))
    expect(await sendKeptLetter(place, other)).toBe('other-account')

    expect(letterBackup.find(5, { id: 7 })).toHaveLength(1)
  })

  test('is left in the browser, for the learner to choose, when the server has another text', async () => {
    keptHere()
    const there = server({ ...draft, revision: 'bbbbbbbbbbbbbbbb-3', text: 'Written elsewhere' })

    expect(await sendKeptLetter(place, there)).toBe('dropped')
    expect(there.save).not.toHaveBeenCalled()
    expect(letterBackup.find(5, { id: 7 })).toHaveLength(1)
  })

  test('is left in the browser when the letter was handed in meanwhile', async () => {
    keptHere()

    expect(await sendKeptLetter(place, server({ ...draft, state: 'waiting' }))).toBe('dropped')
    expect(letterBackup.find(5, { id: 7 })).toHaveLength(1)
  })
})
