import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { emptyPlan, type Letter } from './letter'
import { letterBackup } from './letter-backup'
import { LetterKeeper } from './letter-keeper'
import { Refused } from './requests'
import type { LetterView, RefusedWhy, SaveResult, SentLetter, WritingView } from './types'

const plan = emptyPlan()
const first: LetterView = { failure: null, grade: null, handwriting: null, id: 7, personPoints: null, plan, practice: [], revision: 'r0', savedAt: 0, state: 'draft', text: '', version: 1 }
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
    return { kind } as SaveResult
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

  test('can not be changed until it has been read, and the page tries again by itself', async () => {
    server.isOffline = true
    const keeper = await open()
    expect(keeper.state).toMatchObject({ isRead: false, status: 'unreachable' })
    write(keeper, 'typed at once')
    expect(keeper.state.letter.text).toBe('')
    server.isOffline = false
    await pass(5_000)
    expect(keeper.state).toMatchObject({ isRead: true, status: 'saved' })
    write(keeper, 'typed now')
    await pass(2_000)
    expect(server.letter.text).toBe('typed now')
  })

  test('that comes back out of the history of the browser while a save is on its way is read after that save', async () => {
    const keeper = await open()
    let arrive = () => {}
    const save = server.save.getMockImplementation()!
    server.save.mockImplementationOnce(async (sent) => {
      await new Promise<void>((go) => (arrive = go))
      return save(sent)
    })
    write(keeper, 'x')
    await pass(2_000)
    const loads = server.load.mock.calls.length
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await pass()
    expect(keeper.state).toMatchObject({ isRead: false, status: 'opening' })
    arrive()
    await pass()
    expect(server.load).toHaveBeenCalledTimes(loads + 1)
    expect(keeper.state).toMatchObject({ isRead: true, letter: { text: 'x' }, status: 'saved' })
  })

  test('that is refused at first is read again when the page is shown again', async () => {
    server.refuses = 'signed-out'
    const keeper = keeperFor()
    keeper.start()
    await pass(60_000)
    expect(keeper.state).toMatchObject({ isRead: false, status: 'signed-out' })
    server.refuses = null
    document.dispatchEvent(new Event('visibilitychange'))
    await pass()
    expect(keeper.state).toMatchObject({ isRead: true, status: 'saved' })
  })

  test('is read when the learner asks, too', async () => {
    server.isOffline = true
    const keeper = await open()
    server.isOffline = false
    keeper.tryNow()
    await pass()
    expect(keeper.state).toMatchObject({ isRead: true, status: 'saved' })
  })

  test('a letter typed without a connection is there again after the page is loaded again, still without one, and is sent when the connection is back (#169)', async () => {
    const before = await open()
    server.isOffline = true
    write(before, 'typed offline')
    await pass(2_000)
    before.stop()
    expect(server.letter.text).toBe('')

    // The installed app shows the page from its cache: the letter can't be read, but what was typed is on this device.
    const after = keeperFor()
    after.start()
    await pass()
    expect(after.state).toMatchObject({ isKept: true, isRead: true, letter: { text: 'typed offline' }, origin: 'kept', status: 'offline' })
    write(after, 'typed offline, and more')
    expect(after.state.letter.text).toBe('typed offline, and more')

    server.isOffline = false
    window.dispatchEvent(new Event('online'))
    await pass(2_000)
    expect(server.letter.text).toBe('typed offline, and more')
    expect(after.state.status).toBe('saved')
  })

  test('an old page whose reading fails shows its old text only to read, and then the one that is saved', async () => {
    // An earlier page of this browser saved the newest text, so nothing of it is kept here.
    server.letter = { ...first, revision: `${'a'.repeat(16)}-9`, text: 'newest' }
    server.isOffline = true
    const keeper = keeperFor(ACCOUNT, { ...first, text: 'old' })
    keeper.start()
    await pass()
    expect(keeper.state).toMatchObject({ isRead: false, letter: { text: 'old' }, status: 'unreachable' })
    write(keeper, 'old plus more')
    expect(keeper.state.letter.text).toBe('old')
    server.isOffline = false
    await pass(6_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'newest' }, other: null, status: 'saved' })
  })

  test('says that it can not reach the site once, not at every try', async () => {
    const keeper = await open()
    const seen: string[] = []
    keeper.subscribe(() => seen.push(keeper.state.status))
    server.isOffline = true
    write(keeper, 'x')
    await pass(31_000)
    expect(seen).toEqual(['unsaved', 'saving', 'offline'])
    server.isOffline = false
    await pass(5_000)
    expect(seen.at(-1)).toBe('saved')
  })

  test('a save that the site says it has no copy for, though it has what the save builds on, is not taken: it is not sent again and again', async () => {
    const keeper = await open()
    server.save.mockResolvedValueOnce({ kind: 'other-copy' })
    write(keeper, 'x')
    await pass(30_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'x' }, status: 'not-taken' })
    expect(server.save).toHaveBeenCalledOnce()
  })

  test('a save that the site does not take says so, and is not tried again and again', async () => {
    const keeper = await open()
    server.save.mockResolvedValueOnce({ kind: 'not-taken' })
    write(keeper, 'x')
    await pass(60_000)
    expect(keeper.state.status).toBe('not-taken')
    expect(server.save).toHaveBeenCalledOnce()
    expect(kept()).toEqual(['x'])
    write(keeper, 'xy')
    await pass(2_000)
    expect(keeper.state.status).toBe('saved')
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
    for (const text of ['one', 'one two', 'one two three']) {
      const keeper = await open()
      server.isOffline = true
      write(keeper, text)
      crash(keeper)
      server.isOffline = false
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

  test('going on with this one says whether this browser could keep it', async () => {
    const keeper = await conflict()
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'QuotaExceededError')
    })
    server.isOffline = true
    keeper.choose('mine')
    await pass()
    expect(keeper.state).toMatchObject({ isKept: false, status: 'offline' })
    full.mockRestore()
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

  test('that both open without a connection can not be changed, and both read the letter once it is back', async () => {
    server.isOffline = true
    const a = keeperFor()
    a.start()
    const b = keeperFor()
    b.start()
    await pass()
    write(a, 'typed in A')
    write(b, 'typed in B')
    expect([a.state, b.state]).toMatchObject([
      { isRead: false, letter: { text: '' }, status: 'unreachable' },
      { isRead: false, letter: { text: '' }, status: 'unreachable' },
    ])
    server.isOffline = false
    window.dispatchEvent(new Event('online'))
    await pass(6_000)
    expect([a.state, b.state]).toMatchObject([
      { isRead: true, other: null, status: 'saved' },
      { isRead: true, other: null, status: 'saved' },
    ])
    write(a, 'typed in A')
    await pass(2_000)
    expect(server.letter.text).toBe('typed in A')
  })

  test('a window that opens while another is still writing takes nothing away from it', async () => {
    const mine = await open()
    write(mine, 'abc')
    const second = await open()
    await pass()
    expect(mine.state.origin).toBe('here')
    // Not "the text on this page": it was typed in another one.
    expect(second.state).toMatchObject({ letter: { text: 'abc' }, origin: 'kept', other: null })
    write(mine, 'abcd')
    await pass(2_000)
    expect(mine.state).toMatchObject({ letter: { text: 'abcd' }, other: null, status: 'saved' })
  })

  test('texts that two windows left behind are both shown, the older one beside the editor', async () => {
    const one = await open()
    const two = await open()
    server.isOffline = true
    write(one, 'the older')
    await pass(1_000)
    write(two, 'the newer')
    crash(one)
    crash(two)
    server.isOffline = false
    const keeper = await open()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'the newer' }, offered: { letter: { text: 'the older' } }, other: null, status: 'saved' })
    expect(server.letter.text).toBe('the newer')
    keeper.takeOffered()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'the older' }, notChosen: { text: 'the newer' }, status: 'saved' })
    expect(server.letter.text).toBe('the older')
    expect(localStorage).toHaveLength(0)
  })
})

describe('a window that comes back while another one writes', () => {
  /** What another window that is still open keeps here while it waits for its pause to end. */
  function keptElsewhere(text: string, base = 'r0') {
    letterBackup.keep({ account: ACCOUNT, id: 7, window: 'b'.repeat(16) }, { base, builtOn: {}, letter: { plan, text }, revision: `${'b'.repeat(16)}-1`, task: 9 })
  }
  const comesBack = () => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))

  test('keeps what it typed itself, saves it, and shows the other text beside it', async () => {
    const keeper = await open()
    server.isOffline = true
    write(keeper, 'only typed here')
    await pass(1_000)
    server.isOffline = false
    vi.advanceTimersByTime(100)
    keptElsewhere('typed in the other one')
    comesBack()
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'only typed here' }, offered: { letter: { text: 'typed in the other one' } }, other: null, status: 'saved' })
    expect(server.letter.text).toBe('only typed here')
    expect(kept()).toEqual(['typed in the other one'])
    write(keeper, 'only typed here, and more')
    expect(keeper.state.letter.text).toBe('only typed here, and more')
  })

  test('asks the learner when the other one has saved meanwhile', async () => {
    const keeper = await open()
    server.isOffline = true
    write(keeper, 'only typed here')
    await pass(1_000)
    server.isOffline = false
    server.letter = { ...server.letter, revision: `${'b'.repeat(16)}-1`, savedAt: Date.now(), text: 'saved by the other one' }
    comesBack()
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'only typed here' }, other: { from: 'server', letter: { text: 'saved by the other one' } }, status: 'other-copy' })
    expect(kept()).toEqual(['only typed here'])
  })

  test('that could not read the letter at first takes the other text, and nothing is lost', async () => {
    const other = await open()
    server.isOffline = true
    const keeper = await open()
    write(keeper, 'can not be typed yet')
    server.isOffline = false
    write(other, 'typed in the other one')
    window.dispatchEvent(new Event('focus'))
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'typed in the other one' }, origin: 'kept', status: 'saved' })
    await pass(20_000)
    expect(other.state).toMatchObject({ letter: { text: 'typed in the other one' }, status: 'saved' })
    expect(server.letter.text).toBe('typed in the other one')
    expect(kept()).toEqual([])
  })

  test('that has saved what it typed takes nothing over it: the other text waits beside it', async () => {
    const keeper = await open()
    write(keeper, 'mine')
    await pass(2_000)
    keptElsewhere('typed in the other one')
    comesBack()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'mine' }, offered: { letter: { text: 'typed in the other one' } }, origin: 'saved', status: 'saved' })
    expect(server.letter.text).toBe('mine')
  })

  test('lets the learner go on with the other text, and keeps this one to copy', async () => {
    const keeper = await open()
    write(keeper, 'mine')
    await pass(2_000)
    keptElsewhere('typed in the other one')
    comesBack()
    await pass()
    expect(keeper.state.offered).toMatchObject({ letter: { text: 'typed in the other one' } })
    keeper.takeOffered()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'typed in the other one' }, notChosen: { text: 'mine' }, offered: null, status: 'saved' })
    expect(server.letter.text).toBe('typed in the other one')
    expect(localStorage).toHaveLength(0)
  })

  test('forgets the other text when the learner says so', async () => {
    const keeper = await open()
    keptElsewhere('not needed')
    comesBack()
    await pass()
    keeper.forgetOffered()
    expect(keeper.state.offered).toBeNull()
    expect(kept()).toEqual([])
  })

  test('takes the other text away from beside the editor once its own window has saved it', async () => {
    const keeper = await open()
    keptElsewhere('saved soon')
    comesBack()
    await pass()
    letterBackup.drop({ account: ACCOUNT, id: 7, window: 'b'.repeat(16) }, `${'b'.repeat(16)}-1`)
    window.dispatchEvent(new StorageEvent('storage', { key: `vashabid-letter-${ACCOUNT}-7-${'b'.repeat(16)}` }))
    expect(keeper.state.offered).toBeNull()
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

describe('a letter that closes while a text taken over is not saved yet (#260 review 2)', () => {
  /** A page that typed without a connection, and ended. */
  async function typedOffline(text = 'typed offline') {
    const keeper = await open()
    server.isOffline = true
    write(keeper, text)
    await pass(2_000)
    crash(keeper)
    server.isOffline = false
    return keeper
  }
  /** The page after it takes the text over, and its save does not arrive. */
  async function takesOver() {
    server.fate = ['lost']
    const keeper = await open()
    expect(keeper.state).toMatchObject({ letter: { text: expect.stringContaining('typed offline') }, origin: 'kept', status: 'offline' })
    return keeper
  }
  async function closes(keeper: LetterKeeper, text = '') {
    server.letter = { ...server.letter, revision: 'r9', state: 'waiting', text }
    keeper.tryNow()
    await pass()
    expect(keeper.state.status).toBe('closed')
  }

  test('keeps the text here, to be copied', async () => {
    await typedOffline()
    await closes(await takesOver())
    expect(kept()).toEqual(['typed offline'])
  })

  test('also after two reloads', async () => {
    await typedOffline()
    crash(await takesOver())
    await closes(await takesOver())
    expect(kept()).toEqual(['typed offline'])
  })

  test('keeps the newest of the texts that each go on from the one before', async () => {
    await typedOffline()
    const second = await takesOver()
    server.isOffline = true
    write(second, 'typed offline and more')
    await pass(2_000)
    crash(second)
    server.isOffline = false
    await closes(await takesOver())
    expect(kept()).toEqual(['typed offline and more'])
  })

  test('also while the first page is still open in another tab', async () => {
    const first = await open()
    server.isOffline = true
    write(first, 'typed offline')
    await pass(2_000)
    const second = await open()
    server.isOffline = false
    await closes(second)
    first.tryNow()
    await pass()
    expect(kept()).toEqual(['typed offline'])
  })

  test('stays on the page that took it over when that comes back out of the history, and is sent (#260 review 3)', async () => {
    await typedOffline()
    const keeper = await takesOver()
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await pass()
    expect(keeper.state).toMatchObject({ letter: { text: 'typed offline' }, status: 'saved' })
    expect(server.letter.text).toBe('typed offline')
  })

  test('a text taken from beside the editor while a save is on its way is not dropped when that save arrives (#260 review 3)', async () => {
    await typedOffline()
    // Another device has written on: the text left here waits beside the editor.
    server.letter = { ...first, revision: 'r9', text: 'from another device' }
    const keeper = await open()
    expect(keeper.state.offered?.letter.text).toBe('typed offline')
    const save = server.save.getMockImplementation()!
    let arrive = () => {}
    server.save.mockImplementationOnce(async (sent) => {
      await new Promise<void>((done) => (arrive = done))
      return save(sent)
    })
    write(keeper, 'from another device, and more')
    await pass(2_000)
    server.fate = [undefined as never, 'lost']
    keeper.takeOffered()
    arrive()
    await pass(2_000)
    expect(keeper.state).toMatchObject({ letter: { text: 'typed offline' }, isUnsaved: true })
    expect(kept()).toContain('typed offline')
  })

  test('keeps nothing where the server’s text is that one', async () => {
    await typedOffline()
    await closes(await takesOver(), 'typed offline')
    expect(kept()).toEqual([])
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

  test('says so also when it stops storing while the page finds out what the site has', async () => {
    const keeper = await open()
    write(keeper, 'eins')
    // The site has it; only its answer gets lost.
    server.fate = ['answer-lost']
    await pass(2_000)
    write(keeper, 'eins zwei')
    expect(keeper.state.isKept).toBe(true)
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'QuotaExceededError')
    })
    const load = server.load.getMockImplementation()!
    // The site is gone right after it has said what it has.
    server.load.mockImplementationOnce(async () => {
      const view = await load()
      server.isOffline = true
      return view
    })
    await pass(6_000)
    expect(keeper.state).toMatchObject({ isKept: false, letter: { text: 'eins zwei' }, status: 'offline' })
    full.mockRestore()
  })

  test('is no promise: the page knows it, warns before it is left, and still has the text within the site', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'QuotaExceededError')
    })
    const keeper = await open()
    expect(unload()).toBe(true)
    expect(keeper.state.isKept).toBe(true)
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
