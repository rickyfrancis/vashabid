import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { parseLetter, type Letter } from './letter'
import { letterBackup } from './letter-backup'
import type { LetterView, SaveResult, SentLetter } from './types'

/** After the last key, in milliseconds. */
const PAUSE = 1_500
/** Until the next try without a connection. */
const RETRY = 5_000
/** The server takes 50. */
const MAX_KNOWN = 40

/** `unsaved`: there is something that is not sent yet. `closed`: it is no draft any more. */
export type KeepStatus = 'closed' | 'offline' | 'other-copy' | 'saved' | 'saving' | 'signed-out' | 'unsaved'

export interface KeeperState {
  letter: Letter
  status: KeepStatus
}

/** Not `randomUUID`, which a browser only has on a page with HTTPS. */
const newRevision = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

interface Connection {
  /** The letter as the server has it now. */
  load: () => Promise<LetterView | null>
  save: (sent: SentLetter) => Promise<SaveResult>
}

/**
 * Keeps a letter saved while it is written. One request runs at a time, and each names the revisions this window knows:
 * the server refuses to write over the text of another window.
 */
export class LetterKeeper {
  state: KeeperState
  private readonly id: number
  private known: string[]
  private readonly listeners = new Set<() => void>()
  private running: Promise<unknown> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    { id, plan, revision, text }: LetterView,
    private readonly server: Connection,
  ) {
    this.id = id
    this.known = [revision]
    this.state = { letter: { plan, text }, status: 'saved' }
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly current = () => this.state

  private update(change: Partial<KeeperState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  /** In the browser only: finds what an earlier page could not save, and listens for a connection or a session. */
  start(): void {
    window.addEventListener('online', this.tryNow)
    window.addEventListener('focus', this.tryNow)
    document.addEventListener('visibilitychange', this.saveBeforeLeaving)
    const backup = letterBackup.read(this.id)
    const letter = parseLetter(backup?.letter)
    if (!backup || !letter || JSON.stringify(letter) === JSON.stringify(this.state.letter)) return letterBackup.drop(this.id)
    if (backup.known.includes(this.known[0])) {
      this.known = backup.known
      this.update({ letter, status: 'unsaved' })
      this.schedule(0)
    } else this.update({ letter, status: 'other-copy' })
  }

  stop(): void {
    window.removeEventListener('online', this.tryNow)
    window.removeEventListener('focus', this.tryNow)
    document.removeEventListener('visibilitychange', this.saveBeforeLeaving)
    if (this.state.status === 'unsaved') void this.save()
    clearTimeout(this.timer)
  }

  change(letter: Letter): void {
    const { status } = this.state
    this.update({ letter, status: status === 'saved' || status === 'saving' ? 'unsaved' : status })
    letterBackup.keep(this.id, { known: this.known, letter })
    if (this.state.status === 'unsaved') this.schedule(PAUSE)
  }

  /** Where saving waits for something that may have happened: a connection, a new session. */
  readonly tryNow = (): void => {
    if (this.state.status === 'offline' || this.state.status === 'signed-out') void this.save()
  }

  private readonly saveBeforeLeaving = (): void => {
    if (document.visibilityState === 'hidden' && this.state.status === 'unsaved') void this.save()
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(), ms)
  }

  private async save(): Promise<void> {
    if (this.running) return
    const { letter } = this.state
    this.update({ status: 'saving' })
    let kind: SaveResult['kind']
    try {
      ;({ kind } = await this.request(this.server.save))
    } catch (error) {
      if (isSessionEnded(error)) return this.update({ status: 'signed-out' })
      this.update({ status: 'offline' })
      return this.schedule(RETRY)
    }
    if (kind !== 'saved') return this.update({ status: kind })
    if (this.state.letter === letter) {
      letterBackup.drop(this.id)
      return this.update({ status: 'saved' })
    }
    letterBackup.keep(this.id, { known: this.known, letter: this.state.letter })
    this.update({ status: 'unsaved' })
    this.schedule(PAUSE)
  }

  /** Sends the letter as it is now, and remembers the new revision whether or not an answer comes. */
  private async request<T extends { kind: string }>(send: (sent: SentLetter) => Promise<T>): Promise<T> {
    clearTimeout(this.timer)
    const revision = newRevision()
    const sent: SentLetter = { id: this.id, known: this.known, letter: this.state.letter, revision }
    this.known = [...this.known, revision].slice(-MAX_KNOWN)
    letterBackup.keep(this.id, { known: this.known, letter: this.state.letter })
    const running = send(sent)
    this.running = running
    try {
      const answer = await running
      if (answer.kind === 'saved') this.known = [revision]
      return answer
    } finally {
      this.running = null
    }
  }

  /** Hands the letter in. Throws what `handIn` throws; the letter then goes on being saved. */
  async send<T extends { kind: string }>(handIn: (sent: SentLetter) => Promise<T>): Promise<T> {
    clearTimeout(this.timer)
    await this.running?.catch(() => {})
    try {
      const answer = await this.request(handIn)
      if (answer.kind === 'handed-in') letterBackup.drop(this.id)
      if (answer.kind === 'other-copy') this.update({ status: 'other-copy' })
      return answer
    } catch (error) {
      this.update({ status: isSessionEnded(error) ? 'signed-out' : 'offline' })
      if (this.state.status === 'offline') this.schedule(RETRY)
      throw error
    }
  }

  async takeOther(): Promise<void> {
    const other = await this.server.load()
    if (!other) return this.update({ status: 'closed' })
    letterBackup.drop(this.id)
    this.known = [other.revision]
    this.update({ letter: { plan: other.plan, text: other.text }, status: other.state === 'draft' ? 'saved' : 'closed' })
  }

  async keepMine(): Promise<void> {
    const other = await this.server.load()
    if (other?.state !== 'draft') return this.update({ status: 'closed' })
    this.known = [other.revision]
    await this.save()
  }
}
