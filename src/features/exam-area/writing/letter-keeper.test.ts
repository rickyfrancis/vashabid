import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { emptyPlan, type Letter } from './letter'
import { letterBackup } from './letter-backup'
import { LetterKeeper } from './letter-keeper'
import { Refused } from './requests'
import type { LetterView, RefusedWhy, SentLetter, WritingView } from './types'

const plan = emptyPlan()
const first: LetterView = { failure: null, grade: null, id: 7, plan, revision: 'r0', savedAt: 0, state: 'draft', text: '', version: 1 }
const ACCOUNT = 5
const DAY = 24 * 60 * 60_000

/** The server as it is (`repository.ts`): a save counts only on the revision it builds on, or a second time. */
class FakeServer {
  letter: LetterView = { ...first }
  saves: SentLetter[] = []
  /** What becomes of the next requests: the answer gets lost, or the request does. */
  fate: ('answer-lost' | 'lost')[] = []
  isOffline = false
  refuses: null | RefusedWhy = null
  closed = vi.fn()

  private meet() {
    if (this.refuses) throw new Refused(this.refuses)
    if (this.isOffline) throw new TypeError('Failed to fetch')
  }
  private store(sent: SentLetter, change: Partial<LetterView> = {}) {
    const { base, letter, revision } = sent
    if (this.letter.state !== 'draft') return this.letter.revision === revision && change.state ? 'handed-in' : 'closed'
    if (![base, revision].includes(this.letter.revision)) return 'other-copy'
    this.letter = { ...this.letter, ...letter, ...change, revision, savedAt: Date.now() }
    return change.state ? 'handed-in' : 'saved'
  }
  load = vi.fn(async () => {
    this.meet()
    return { first: { ...this.letter }, second: null } as WritingView
  })
  save = vi.fn(async (sent: SentLetter) => {
    this.saves.push(sent)
    this.meet()
    const fate = this.fate.shift()
    if (fate === 'lost') throw new TypeError('Failed to fetch')
    const kind = this.store(sent) as 'closed' | 'other-copy' | 'saved'
    if (fate) throw new TypeError('Failed to fetch')
    return { kind }
  })
  handIn = vi.fn(async (sent: SentLetter) => {
    this.meet()
    const fate = this.fate.shift()
    const kind = this.store(sent, { state: 'waiting' }) as 'closed' | 'handed-in' | 'other-copy'
    if (fate) throw new TypeError('Failed to fetch')
    return { kind }
  })
}

let server: FakeServer
const keepers: LetterKeeper[] = []
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const write = (keeper: LetterKeeper, text: string) => keeper.change({ plan, text })
const kept = (account = ACCOUNT) => letterBackup.find(account, { id: 7 }).map(({ letter }) => letter.text)

function keeperFor(account = ACCOUNT, from: LetterView = first) {
  const keeper = new LetterKeeper(from, { account, task: 9 }, server)
  keepers.push(keeper)
  return keeper
}
async function open(account = ACCOUNT) {
  const keeper = keeperFor(account)
  keeper.start()
  await pass()
  return keeper
}
/** As when the browser ends the page: nothing more runs. */
function crash(keeper: LetterKeeper) {
  const { isOffline } = server
  server.isOffline = true
  keeper.stop()
  server.isOffline = isOffline
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-10T10:00:00Z') })
  localStorage.clear()
  letterBackup.forgetOld(Infinity)
  server = new FakeServer()
})
afterEach(() => {
  keepers.splice(0).forEach((keeper) => keeper.stop())
  vi.useRealTimers()
})

describe('keeping a letter while it is written', () => {
  test('saves soon after the last key, on the revision it builds on, and keeps nothing here once that has arrived', async () => {
    const keeper = await open()
    write(keeper, 'Sehr')
    await pass(500)
    write(keeper, 'Sehr geehrte')
    expect(keeper.state.status).toBe('unsaved')
    expect(kept()).toEqual(['Sehr geehrte'])
    await pass(2_000)
    expect(server.saves).toMatchObject([{ base: 'r0', id: 7, letter: { text: 'Sehr geehrte' } }])
    expect(keeper.state.status).toBe('saved')
    expect(localStorage).toHaveLength(0)

    write(keeper, 'Sehr geehrte Frau')
    await pass(2_000)
    expect(server.saves[1].base).toBe(server.saves[0].revision)
  })

  test('keeps on writing while it saves, one request after the other', async () => {
    let go = () => {}
    const keeper = await open()
    const save = server.save.getMockImplementation()!
    server.save.mockImplementationOnce(async (sent) => {
      await new Promise<void>((resolve) => (go = resolve))
      return save(sent)
    })
    write(keeper, 'a')
    await pass(2_000)
    write(keeper, 'ab')
    await pass(5_000)
    expect(server.save).toHaveBeenCalledTimes(1)
    go()
    await pass()
    // "a" has arrived, "ab" has not.
    expect(kept()).toEqual(['ab'])
    await pass(2_000)
    expect(server.letter.text).toBe('ab')
    expect(keeper.state).toMatchObject({ letter: { text: 'ab' }, status: 'saved' })
  })

  test('goes on as if nothing had been after ten minutes offline, whatever arrived meanwhile', async () => {
    const keeper = await open()
    write(keeper, 'before')
    await pass(2_000)
    // The server has this one, only its answer got lost.
    server.fate = ['answer-lost']
    write(keeper, 'lost answer')
    await pass(2_000)
    server.isOffline = true
    for (let minute = 1; minute <= 10; minute += 1) {
      write(keeper, `minute ${minute}`)
      await pass(60_000)
      expect(keeper.state).toMatchObject({ isKept: true, letter: { text: `minute ${minute}` }, status: 'offline' })
    }
    expect(server.saves.length).toBeGreaterThan(60)
    server.isOffline = false
    await pass(6_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'minute 10' }, other: null, status: 'saved' })
    expect(server.letter.text).toBe('minute 10')
    expect(localStorage).toHaveLength(0)
  })

  test('tries the same text again under the same revision', async () => {
    const keeper = await open()
    server.isOffline = true
    write(keeper, 'x')
    await pass(30_000)
    expect(server.saves.length).toBeGreaterThan(3)
    expect(new Set(server.saves.map(({ revision }) => revision)).size).toBe(1)
  })

  test('tries at once when the connection is back', async () => {
    const keeper = await open()
    server.isOffline = true
    write(keeper, 'x')
    await pass(2_000)
    server.isOffline = false
    window.dispatchEvent(new Event('online'))
    await pass()
    expect(keeper.state.status).toBe('saved')
  })

  test.each(['signed-out', 'switched-off', 'other-account'] as const)('%s: keeps the text and waits for the learner to come back', async (why) => {
    const keeper = await open()
    server.refuses = why
    write(keeper, 'x')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'x' }, status: why })
    await pass(60_000)
    expect(server.saves).toHaveLength(1)
    expect(kept()).toEqual(['x'])
    server.refuses = null
    window.dispatchEvent(new Event('focus'))
    await pass()
    expect(keeper.state.status).toBe('saved')
    expect(server.letter.text).toBe('x')
  })
})

describe('opening a letter', () => {
  test('reads it anew before anybody types: the page may be an old one', async () => {
    server.letter = { ...first, revision: 'r9', text: 'newer than the page' }
    const keeper = keeperFor()
    keeper.start()
    expect(keeper.state.status).toBe('opening')
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'newer than the page' }, status: 'saved' })
    write(keeper, 'newer than the page, and more')
    await pass(2_000)
    expect(keeper.state.status).toBe('saved')
  })

  test('reads it anew when the page comes back out of the history of the browser', async () => {
    const keeper = await open()
    server.letter = { ...first, revision: 'r9', text: 'written meanwhile' }
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    expect(keeper.state.status).toBe('opening')
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'written meanwhile' }, status: 'saved' })
  })

  test('lets one write without a connection, and sorts it out when it is back', async () => {
    server.isOffline = true
    const keeper = await open()
    expect(keeper.state.status).toBe('offline')
    write(keeper, 'typed at once')
    server.isOffline = false
    await pass(10_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'typed at once' }, status: 'saved' })
  })

  test('has what an earlier page could not save, also if one of its saves had arrived', async () => {
    const before = await open()
    server.fate = ['answer-lost']
    write(before, 'has arrived')
    await pass(2_000)
    server.isOffline = true
    write(before, 'not yet saved')
    crash(before)
    expect(kept()).toEqual(['not yet saved'])

    server.isOffline = false
    const after = await open()
    expect(after.state.letter.text).toBe('not yet saved')
    await pass(2_000)
    expect(after.state).toMatchObject({ other: null, status: 'saved' })
    expect(server.letter.text).toBe('not yet saved')
    expect(localStorage).toHaveLength(0)
  })

  test('has it on an old page too, which knows neither the text nor what it builds on', async () => {
    server.letter = { ...first, revision: 'r9', text: 'saved' }
    const before = await open()
    server.isOffline = true
    write(before, 'saved, and more')
    crash(before)
    server.isOffline = false
    // The page is made with the letter as it was at first.
    const after = await open()
    expect(after.state).toMatchObject({ letter: { text: 'saved, and more' }, other: null, status: 'saved' })
  })

  test('has it also after several pages without a connection', async () => {
    server.isOffline = true
    for (const text of ['one', 'one two', 'one two three']) {
      const keeper = await open()
      write(keeper, text)
      crash(keeper)
    }
    server.isOffline = false
    const keeper = await open()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'one two three' }, other: null, status: 'saved' })
    expect(localStorage).toHaveLength(0)
  })
})

describe('two windows', () => {
  async function conflict() {
    const mine = await open()
    const theirs = await open()
    write(theirs, 'from the other window')
    await pass(2_000)
    write(mine, 'mine')
    await pass(2_000)
    expect(mine.state).toMatchObject({ letter: { text: 'mine' }, other: { from: 'server', letter: { text: 'from the other window' } }, status: 'other-copy' })
    expect(mine.state.other!.at).toBe(server.letter.savedAt)
    expect(kept()).toEqual(['mine'])
    await pass(60_000)
    expect(server.letter.text).toBe('from the other window')
    return mine
  }

  test('a text that was changed in both is never overwritten; going on with the other one keeps this one to copy', async () => {
    const keeper = await conflict()
    keeper.choose('other')
    expect(keeper.state).toMatchObject({ letter: { text: 'from the other window' }, notChosen: { text: 'mine' }, other: null, status: 'saved' })
    expect(localStorage).toHaveLength(0)
    write(keeper, 'from the other window, and more')
    await pass(2_000)
    expect(keeper.state.status).toBe('saved')
  })

  test('going on with this one keeps the other to copy, also without a connection', async () => {
    const keeper = await conflict()
    server.isOffline = true
    keeper.choose('mine')
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'mine' }, notChosen: { text: 'from the other window' }, other: null, status: 'offline' })
    expect(kept()).toEqual(['mine'])
    server.isOffline = false
    await pass(6_000)
    expect(keeper.state.status).toBe('saved')
    expect(server.letter.text).toBe('mine')
  })

  test('what one could not send stays, whatever the other one saves', async () => {
    const mine = await open()
    const theirs = await open()
    server.refuses = 'signed-out'
    write(mine, 'not sent')
    await pass(2_000)
    server.refuses = null
    write(theirs, 'sent')
    await pass(2_000)
    expect(theirs.state.status).toBe('saved')
    expect(kept()).toEqual(['not sent'])
    window.dispatchEvent(new Event('focus'))
    await pass()
    expect(mine.state).toMatchObject({ letter: { text: 'not sent' }, other: { letter: { text: 'sent' } }, status: 'other-copy' })
  })

  test('a window that opens while another is still writing takes nothing away from it', async () => {
    const mine = await open()
    write(mine, 'abc')
    const second = await open()
    await pass()
    expect(second.state).toMatchObject({ letter: { text: 'abc' }, other: null })
    write(mine, 'abcd')
    await pass(2_000)
    expect(mine.state).toMatchObject({ letter: { text: 'abcd' }, other: null, status: 'saved' })
  })

  test('texts that two windows left behind are both shown', async () => {
    server.isOffline = true
    const one = await open()
    const two = await open()
    write(one, 'the older')
    await pass(1_000)
    write(two, 'the newer')
    crash(one)
    crash(two)
    server.isOffline = false
    const keeper = await open()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'the newer' }, other: { from: 'browser', letter: { text: 'the older' } }, status: 'other-copy' })
    expect(server.letter.text).toBe('the newer')
    keeper.choose('other')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'the older' }, notChosen: { text: 'the newer' }, status: 'saved' })
    expect(server.letter.text).toBe('the older')
    expect(localStorage).toHaveLength(0)
  })
})

describe('another account in the same browser', () => {
  test('finds nothing of the first, and takes nothing away from it', async () => {
    const mine = await open()
    server.refuses = 'other-account'
    write(mine, 'mine alone')
    await pass(2_000)
    crash(mine)
    server.refuses = null

    const theirs = await open(6)
    expect(theirs.state).toMatchObject({ letter: { text: '' }, other: null, status: 'saved' })
    write(theirs, 'theirs')
    await pass(2_000)
    expect(kept()).toEqual(['mine alone'])
    expect(kept(6)).toEqual([])
  })
})

describe('a letter that is no draft any more', () => {
  test('was handed in elsewhere: the page goes on to it, and what was typed here stays', async () => {
    const keeper = await open()
    server.letter = { ...first, revision: 'r9', state: 'waiting', text: 'handed in elsewhere' }
    write(keeper, 'typed here')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'typed here' }, status: 'closed' })
    expect(server.closed).toHaveBeenCalledWith(expect.objectContaining({ first: expect.objectContaining({ text: 'handed in elsewhere' }) }))
    await pass(60_000)
    expect(server.saves).toHaveLength(1)
    expect(kept()).toEqual(['typed here'])
  })

  test('the same when it turns out by opening it', async () => {
    server.letter = { ...first, revision: 'r9', state: 'done', text: 'x' }
    const keeper = await open()
    expect(keeper.state.status).toBe('closed')
    expect(server.closed).toHaveBeenCalledOnce()
  })
})

describe('handing in', () => {
  const send = (keeper: LetterKeeper) => keeper.send(server.handIn)

  test('right after typing takes what is written now, and then nothing runs or is kept here any more', async () => {
    const keeper = await open()
    write(keeper, 'the end')
    expect(await send(keeper)).toEqual({ kind: 'handed-in' })
    expect(server.letter).toMatchObject({ state: 'waiting', text: 'the end' })
    expect(localStorage).toHaveLength(0)
    keeper.stop()
    await pass(60_000)
    expect(server.save).not.toHaveBeenCalled()
    expect(server.closed).not.toHaveBeenCalled()
  })

  test('waits for the save that is on its way, whose answer may get lost', async () => {
    const keeper = await open()
    server.fate = ['answer-lost']
    write(keeper, 'a')
    await pass(1_600)
    write(keeper, 'ab')
    expect(await send(keeper)).toEqual({ kind: 'handed-in' })
    expect(server.letter).toMatchObject({ state: 'waiting', text: 'ab' })
  })

  test('that failed keeps the text, which goes on being saved', async () => {
    const keeper = await open()
    server.isOffline = true
    write(keeper, 'x')
    await expect(send(keeper)).rejects.toThrow()
    expect(keeper.state.status).toBe('offline')
    expect(kept()).toEqual(['x'])
    server.isOffline = false
    await pass(6_000)
    expect(keeper.state.status).toBe('saved')
  })

  test('whose answer got lost goes on to the letter, and keeps nothing: the server has exactly this text', async () => {
    const keeper = await open()
    write(keeper, 'x')
    server.fate = ['answer-lost']
    await expect(send(keeper)).rejects.toThrow()
    await pass(6_000)
    expect(server.closed).toHaveBeenCalledOnce()
    expect(localStorage).toHaveLength(0)
  })

  test('of a letter that another window has changed asks which one first', async () => {
    const keeper = await open()
    write(keeper, 'mine')
    server.letter = { ...first, revision: 'r9', text: 'theirs' }
    expect(await send(keeper)).toEqual({ kind: 'other-copy' })
    expect(keeper.state).toMatchObject({ other: { letter: { text: 'theirs' } }, status: 'other-copy' })
  })

  test('of a second version without a change ends in "saved"', async () => {
    const keeper = await open()
    write(keeper, 'the same')
    expect(await keeper.send(async () => ({ kind: 'unchanged' }))).toEqual({ kind: 'unchanged' })
    await pass(100)
    expect(keeper.state.status).toBe('saved')
    expect(server.letter.text).toBe('the same')
  })
})

describe('a browser that stores nothing', () => {
  const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

  test('is no promise: the page knows it, warns before it is left, and still has the text within the site', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'QuotaExceededError')
    })
    const keeper = await open()
    expect(unload()).toBe(true)
    server.isOffline = true
    write(keeper, 'x')
    await pass(2_000)
    expect(keeper.state).toMatchObject({ isKept: false, letter: { text: 'x' }, status: 'offline' })
    expect(unload()).toBe(false)
    keeper.stop()
    await pass()
    expect(unload()).toBe(false)

    server.isOffline = false
    const again = await open()
    await pass(2_000)
    expect(again.state).toMatchObject({ letter: { text: 'x' }, status: 'saved' })
    expect(unload()).toBe(true)
    full.mockRestore()
  })
})

describe('what stays in this browser', () => {
  const entry = (letter: Letter) => ({ base: 'r0', builtOn: {}, letter, revision: 'a'.repeat(16) + '-1', task: 9 })
  const place = (account: number) => ({ account, id: 7, window: 'a'.repeat(16) })

  test('goes after 30 days, whoever opens the site', () => {
    letterBackup.keep(place(5), entry({ plan, text: 'old' }))
    vi.setSystemTime(Date.now() + 29 * DAY)
    letterBackup.keep(place(6), entry({ plan, text: 'newer one' }))
    letterBackup.forgetOld()
    expect(kept()).toEqual(['old'])
    vi.setSystemTime(Date.now() + 2 * DAY)
    letterBackup.forgetOld()
    expect(kept()).toEqual([])
    expect(letterBackup.find(6, { task: 9 })).toMatchObject([{ account: 6, letter: { text: 'newer one' }, words: 2 }])
  })

  test('and that is no letter is passed over', () => {
    localStorage.setItem(`vashabid-letter-5-7-${'b'.repeat(16)}`, '{"letter":7}')
    localStorage.setItem(`vashabid-letter-5-7-${'c'.repeat(16)}`, 'no JSON')
    localStorage.setItem('something-else', '1')
    expect(letterBackup.find(5, { id: 7 })).toEqual([])
    letterBackup.forgetOld()
    expect(Object.keys(localStorage)).toEqual(['something-else'])
  })
})
