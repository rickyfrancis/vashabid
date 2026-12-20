/** What waits to be sent. A `text` is a typed answer, a `recording` a spoken one. */
export type OutboxKind = 'recording' | 'text'

export interface OutboxItem {
  /** The marker of the account it belongs to: nothing else sends it. */
  account: string
  attempts: number
  createdAt: number
  id: string
  kind: OutboxKind
  /** Not before this time (backoff). */
  nextAt: number
  /** What the sender of its kind needs; a `Blob` for a recording. */
  payload: unknown
  /** What it answers: a task, a letter. The newest text of a task is the only one kept. */
  task: string
}

/**
 * `sent`: the server has it. `retry`: no connection or a server error. `refused`: the server will never take it.
 * `dropped`: there is nothing left that the outbox could send, and nothing to say about it.
 * `other-account`: somebody else is signed in: nothing more is sent for this account until a page reports it (`resume`).
 */
export type SendResult = 'dropped' | 'other-account' | 'refused' | 'retry' | 'sent'
export type Send = (item: OutboxItem) => Promise<SendResult>

/** Where the items are kept: the browser's own database in the browser (`idbStore`), memory in a test. */
export interface OutboxStore {
  all(): Promise<OutboxItem[]>
  put(item: OutboxItem): Promise<void>
  remove(id: string): Promise<void>
}

export interface OutboxState {
  /** When something was last sent, by this device. */
  lastSentAt: null | number
  /** How many the server refused since the page was opened. */
  refused: number
  waiting: number
}

/** The same days as a letter that stays in the browser (`KEPT_DAYS`). */
const KEPT_DAYS = 30
const FIRST_WAIT_MS = 1_000
const LONGEST_WAIT_MS = 60_000

export function memoryStore(): OutboxStore {
  const items = new Map<string, OutboxItem>()
  return {
    all: async () => [...items.values()],
    put: async (item) => void items.set(item.id, item),
    remove: async (id) => void items.delete(id),
  }
}

/**
 * What a learner typed or recorded and the server has not got yet (#169). It is kept until the server has it, so a lost
 * connection, a reload or a closed app loses nothing; it is sent in the order it was put in, one at a time, tried again
 * with a longer wait each time, and only for the account it belongs to.
 */
export class Outbox {
  /** Accounts the server said are not signed in any more. */
  private readonly held = new Set<string>()
  private lastSentAt: null | number = null
  private readonly refused = new Map<string, number>()
  private running: Promise<void> | null = null
  private sequence = 0
  private readonly listeners = new Set<() => void>()
  private readonly sentListeners = new Set<(item: OutboxItem) => void>()

  constructor(
    private readonly store: OutboxStore,
    private readonly senders: Partial<Record<OutboxKind, Send>>,
    private readonly now: () => number = Date.now,
  ) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Tells who listens which item the server has taken: a page that waits for its recording to arrive. */
  readonly onSent = (listener: (item: OutboxItem) => void) => {
    this.sentListeners.add(listener)
    return () => void this.sentListeners.delete(listener)
  }

  private changed() {
    this.listeners.forEach((listener) => listener())
  }

  /** Puts it in. A text replaces the earlier text of the same task. */
  async add(item: Pick<OutboxItem, 'account' | 'kind' | 'payload' | 'task'>): Promise<string> {
    if (item.kind === 'text') {
      const earlier = (await this.store.all()).filter(({ account, kind, task }) => kind === 'text' && account === item.account && task === item.task)
      for (const { id } of earlier) await this.store.remove(id)
    }
    this.sequence += 1
    const id = `${this.now()}-${this.sequence}-${Math.random().toString(36).slice(2, 8)}`
    await this.store.put({ ...item, attempts: 0, createdAt: this.now(), id, nextAt: 0 })
    this.changed()
    return id
  }

  async state(account: string): Promise<OutboxState> {
    const waiting = (await this.store.all()).filter((item) => item.account === account).length
    return { lastSentAt: this.lastSentAt, refused: this.refused.get(account) ?? 0, waiting }
  }

  /**
   * Sends what waits for this account, oldest first, and stops at the first that can't be sent: what comes after it
   * would arrive before it. `now`: the connection is back, so the waiting time doesn't count.
   */
  flush(account: string, { now = false }: { now?: boolean } = {}): Promise<void> {
    const done = (this.running ?? Promise.resolve()).then(() => this.send(account, now))
    this.running = done.catch(() => {})
    return done
  }

  /** A page reports this account: it may be sent for again. */
  resume(account: string): void {
    this.held.delete(account)
  }

  private async send(account: string, now: boolean): Promise<void> {
    if (this.held.has(account)) return
    const waiting = (await this.store.all()).filter((item) => item.account === account).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    for (const item of waiting) {
      const send = this.senders[item.kind]
      if (!send) continue
      if (!now && item.nextAt > this.now()) return
      const result = await send(item).catch((): SendResult => 'retry')
      if (result === 'other-account') return void this.held.add(account)
      if (result === 'retry') {
        const wait = Math.min(FIRST_WAIT_MS * 2 ** item.attempts, LONGEST_WAIT_MS)
        await this.store.put({ ...item, attempts: item.attempts + 1, nextAt: this.now() + wait })
        return this.changed()
      }
      await this.store.remove(item.id)
      if (result === 'sent') this.lastSentAt = this.now()
      else if (result === 'refused') this.refused.set(account, (this.refused.get(account) ?? 0) + 1)
      this.changed()
      if (result === 'sent') this.sentListeners.forEach((listener) => listener(item))
    }
  }

  async waitingRecordings(account: string): Promise<number> {
    return (await this.store.all()).filter((item) => item.account === account && item.kind === 'recording').length
  }

  /** Deletes what waits for this account: the learner signs out, and has been told. */
  async discard(account: string): Promise<void> {
    for (const item of await this.store.all()) if (item.account === account) await this.store.remove(item.id)
    this.changed()
  }

  /** Removes what is too old. */
  async forgetOld(): Promise<void> {
    for (const { createdAt, id } of await this.store.all()) {
      if (this.now() - createdAt > KEPT_DAYS * 24 * 60 * 60_000) await this.store.remove(id)
    }
    this.changed()
  }
}
