import { vi, describe, expect, it } from 'vitest'

import { Outbox, memoryStore, type Send } from './outbox'

function setup(sender: Send = async () => 'sent') {
  const clock = { now: 1_000 }
  const sent: string[] = []
  const send: Send = async (item) => {
    sent.push(`${item.account}:${item.kind}:${item.task}:${String(item.payload)}`)
    return sender(item)
  }
  const outbox = new Outbox(memoryStore(), { recording: send, text: send }, () => clock.now)
  return { clock, outbox, sent }
}

describe('the outbox', () => {
  it('sends what waits, in the order it was put in, and then says that it was sent', async () => {
    const { clock, outbox, sent } = setup()
    await outbox.add({ account: 'a1', kind: 'text', payload: 'first', task: 't1' })
    clock.now += 10
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'second', task: 't2' })

    expect((await outbox.state('a1')).waiting).toBe(2)
    await outbox.flush('a1')

    expect(sent).toEqual(['a1:text:t1:first', 'a1:recording:t2:second'])
    expect(await outbox.state('a1')).toMatchObject({ lastSentAt: 1_010, waiting: 0 })
  })

  it('keeps only the newest text of a task', async () => {
    const { outbox, sent } = setup()
    await outbox.add({ account: 'a1', kind: 'text', payload: 'old', task: 't1' })
    await outbox.add({ account: 'a1', kind: 'text', payload: 'new', task: 't1' })
    await outbox.flush('a1')

    expect(sent).toEqual(['a1:text:t1:new'])
  })

  it('keeps every recording', async () => {
    const { outbox, sent } = setup()
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'one', task: 't1' })
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'two', task: 't1' })
    await outbox.flush('a1')

    expect(sent).toHaveLength(2)
  })

  it("never sends one account's items for another", async () => {
    const { outbox, sent } = setup()
    await outbox.add({ account: 'a1', kind: 'text', payload: 'mine', task: 't1' })
    await outbox.flush('b2')

    expect(sent).toEqual([])
    expect((await outbox.state('a1')).waiting).toBe(1)
    expect((await outbox.state('b2')).waiting).toBe(0)
  })

  it('stops at the first one that cannot be sent, tries again later with a longer wait, and loses nothing', async () => {
    let online = false
    const { clock, outbox, sent } = setup(async () => (online ? 'sent' : 'retry'))
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    await outbox.add({ account: 'a1', kind: 'text', payload: 'two', task: 't2' })

    await outbox.flush('a1')
    expect(sent).toEqual(['a1:text:t1:one'])
    // Too early: nothing is tried.
    await outbox.flush('a1')
    expect(sent).toHaveLength(1)

    clock.now += 1_000
    await outbox.flush('a1')
    expect(sent).toHaveLength(2)
    // The second wait is longer than the first.
    clock.now += 1_000
    await outbox.flush('a1')
    expect(sent).toHaveLength(2)

    online = true
    clock.now += 60_000
    await outbox.flush('a1')
    expect(sent.slice(2)).toEqual(['a1:text:t1:one', 'a1:text:t2:two'])
    expect((await outbox.state('a1')).waiting).toBe(0)
  })

  it('tries at once when asked to, as when the connection is back', async () => {
    let online = false
    const { outbox, sent } = setup(async () => (online ? 'sent' : 'retry'))
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    await outbox.flush('a1')
    online = true
    await outbox.flush('a1', { now: true })

    expect(sent).toHaveLength(2)
    expect((await outbox.state('a1')).waiting).toBe(0)
  })

  it('drops what the server refuses for good, and says so', async () => {
    const { outbox } = setup(async () => 'refused')
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    await outbox.flush('a1')

    expect(await outbox.state('a1')).toMatchObject({ refused: 1, waiting: 0 })
  })

  it('sends one item at a time, also when asked twice', async () => {
    let running = 0
    let most = 0
    const { outbox } = setup(async () => {
      running += 1
      most = Math.max(most, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running -= 1
      return 'sent'
    })
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    await outbox.add({ account: 'a1', kind: 'text', payload: 'two', task: 't2' })
    await Promise.all([outbox.flush('a1'), outbox.flush('a1')])

    expect(most).toBe(1)
  })

  it('keeps what an account left when it signs out, for its next visit, and forgets it after the days the site keeps typed text', async () => {
    const { clock, outbox } = setup()
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    clock.now += 29 * 24 * 60 * 60_000
    await outbox.forgetOld()
    expect((await outbox.state('a1')).waiting).toBe(1)

    clock.now += 2 * 24 * 60 * 60_000
    await outbox.forgetOld()
    expect((await outbox.state('a1')).waiting).toBe(0)
  })

  it('tells the page which item was sent, so that the page can go on', async () => {
    const { outbox } = setup()
    const told: string[] = []
    outbox.onSent((item) => told.push(`${item.task}`))
    const id = await outbox.add({ account: 'a1', kind: 'recording', payload: 'one', task: 't1' })
    await outbox.flush('a1')

    expect(id).toEqual(expect.any(String))
    expect(told).toEqual(['t1'])
  })

  it('leaves the items of a kind that has no sender where they are', async () => {
    const outbox = new Outbox(memoryStore(), { recording: async () => 'sent' }, () => 1)
    await outbox.add({ account: 'a1', kind: 'text', payload: 'one', task: 't1' })
    await outbox.flush('a1')

    expect((await outbox.state('a1')).waiting).toBe(1)
  })
})

describe('the outbox after the first review (#169)', () => {
  const item = (account: string, kind: 'recording' | 'text' = 'recording') => ({ account, kind, payload: 'x', task: `${account}:${kind}` })

  it('goes on sending after a flush that failed: a failing store does not stall it for good', async () => {
    const store = memoryStore()
    const all = store.all
    const outbox = new Outbox(store, { recording: async () => 'sent' })
    await outbox.add(item('a1'))
    store.all = async () => Promise.reject(new Error('the database is gone'))
    await expect(outbox.flush('a1')).rejects.toThrow('the database is gone')
    store.all = all
    await outbox.flush('a1')

    expect((await outbox.state('a1')).waiting).toBe(0)
  })

  it('counts what the server refused for the account it belonged to only', async () => {
    const outbox = new Outbox(memoryStore(), { recording: async () => 'refused' })
    await outbox.add(item('a1'))
    await outbox.flush('a1')

    expect((await outbox.state('a1')).refused).toBe(1)
    expect((await outbox.state('b2')).refused).toBe(0)
  })

  it('removes what has nothing left to send without saying that it was sent or refused', async () => {
    const outbox = new Outbox(memoryStore(), { text: async () => 'dropped' })
    const sent: string[] = []
    outbox.onSent(({ task }) => sent.push(task))
    await outbox.add(item('a1', 'text'))
    await outbox.flush('a1')

    expect(await outbox.state('a1')).toMatchObject({ refused: 0, waiting: 0 })
    expect(sent).toEqual([])
  })

  it('says how many recordings wait, and deletes everything of one account when it signs out', async () => {
    const outbox = new Outbox(memoryStore(), {})
    await outbox.add(item('a1'))
    await outbox.add(item('a1', 'text'))
    await outbox.add(item('b2'))

    expect(await outbox.waitingRecordings('a1')).toBe(1)
    await outbox.discard('a1')
    expect((await outbox.state('a1')).waiting).toBe(0)
    expect((await outbox.state('b2')).waiting).toBe(1)
  })
})

describe('an account that is not the one signed in any more (#169)', () => {
  it('is not sent for again until a page reports it again', async () => {
    const send = vi.fn(async () => 'other-account' as const)
    const outbox = new Outbox(memoryStore(), { recording: send })
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 't' })
    await outbox.flush('a1')
    await outbox.flush('a1', { now: true })

    expect(send).toHaveBeenCalledTimes(1)
    expect((await outbox.state('a1')).waiting).toBe(1)

    outbox.resume('a1')
    await outbox.flush('a1', { now: true })
    expect(send).toHaveBeenCalledTimes(2)
  })
})
