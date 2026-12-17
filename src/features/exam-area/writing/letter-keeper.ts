import { isSameLetter, type Letter } from './letter'
import { including, isAmong, letterBackup, newWindow, type FoundLetter, type Place, type Revisions } from './letter-backup'
import { whyRefused } from './requests'
import type { HandInResult, LetterView, RefusedWhy, SaveResult, SentLetter, WritingView } from './types'

/** After the last key, in milliseconds. */
const PAUSE = 1_500
/** Until the next try without a connection. */
const RETRY = 5_000

/**
 * `opening`: it is being read anew, and nobody may type yet. `unsaved`: there is something that is not sent yet.
 * `other-copy`: there are two texts, and the learner has to choose. `closed`: it is no draft any more.
 */
export type KeepStatus = 'closed' | 'handed-in' | 'offline' | 'opening' | 'other-copy' | 'saved' | 'saving' | 'unsaved' | RefusedWhy

/** A text that says something else than the one on the page: the server's, or one that an earlier page left in this browser. */
export type OtherText = { at: number; letter: Letter } & ({ from: 'browser'; kept: FoundLetter } | { from: 'server'; revision: string })

export interface KeeperState {
  /** When the letter was last changed. */
  at: number
  /** Whether what is not saved will still be in this browser when the page is gone. */
  isKept: boolean
  letter: Letter
  /** The text that was not chosen, to copy something from. */
  notChosen: Letter | null
  other: null | OtherText
  status: KeepStatus
}

interface Connection {
  /** It is no draft any more: the page should go on to what it is now. */
  closed: (view: null | WritingView) => void
  load: () => Promise<null | WritingView>
  save: (sent: SentLetter) => Promise<SaveResult>
}

const letterOf = ({ plan, text }: Letter): Letter => ({ plan, text })

/**
 * Keeps a letter saved while it is written.
 *
 * Every text gets a revision: the name of this window and a number. A save names the last revision the server confirmed,
 * and the server stores it only on that one. If it has another, because the answer to an earlier save got lost, the
 * letter is read again: a revision from here is gone on from, however long ago it was sent; any other is the work of
 * another window, and then the learner chooses.
 *
 * What the server has not confirmed is in this browser (`letterBackup`). It goes when the server has exactly that text,
 * or one that was made from it, or when the learner chooses another. One request runs at a time.
 */
export class LetterKeeper {
  state: KeeperState
  private base: string
  /** The revisions of earlier pages that this text goes on from and the server may have. */
  private builtOn: Revisions = {}
  private count = 0
  private hasOpened = false
  private isStopped = true
  private readonly listeners = new Set<() => void>()
  private readonly place: Place
  private readonly task: number
  /** What other pages left here, to be asked about once this text is saved. */
  private remaining: FoundLetter[] = []
  private revision: string
  private running: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    draft: LetterView,
    { account, task }: { account: number; task: number },
    private readonly server: Connection,
  ) {
    this.base = draft.revision
    this.revision = draft.revision
    this.place = { account, id: draft.id, window: newWindow() }
    this.task = task
    this.state = { at: draft.savedAt, isKept: true, letter: letterOf(draft), notChosen: null, other: null, status: 'opening' }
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

  private get isConfirmed(): boolean {
    return this.revision === this.base
  }

  /** Whether the page has gone on, or waits for the learner: then nothing is sent. */
  private get isAtRest(): boolean {
    return ['closed', 'handed-in', 'other-copy'].includes(this.state.status)
  }

  /** In the browser only: reads the letter anew, and finds what an earlier page could not save. */
  start(): void {
    this.isStopped = false
    window.addEventListener('online', this.tryNow)
    window.addEventListener('focus', this.tryNow)
    window.addEventListener('pageshow', this.reopen)
    document.addEventListener('visibilitychange', this.saveBeforeLeaving)
    void this.goOn()
  }

  stop(): void {
    this.isStopped = true
    clearTimeout(this.timer)
    window.removeEventListener('online', this.tryNow)
    window.removeEventListener('focus', this.tryNow)
    window.removeEventListener('pageshow', this.reopen)
    document.removeEventListener('visibilitychange', this.saveBeforeLeaving)
    if (!this.isConfirmed) void this.goOn()
  }

  change(letter: Letter): void {
    const { status } = this.state
    if (this.isAtRest || status === 'opening') return
    this.count += 1
    this.revision = `${this.place.window}-${this.count}`
    this.update({ at: Date.now(), isKept: this.keep(letter), letter, status: status === 'saved' || status === 'saving' ? 'unsaved' : status })
    if (this.state.status === 'unsaved') this.schedule(PAUSE)
  }

  /** Goes on with one of two texts. The other one stays on the page to be copied. */
  choose(which: 'mine' | 'other'): void {
    const { at: changed, letter: mine, other } = this.state
    if (!other) return
    const [at, letter, notChosen] = which === 'mine' ? [changed, mine, other.letter] : [other.at, other.letter, mine]
    if (other.from === 'browser') {
      if (which === 'mine') letterBackup.drop(other.kept, other.kept.revision)
      else this.adopt(other.kept, this.base)
    } else {
      this.base = other.revision
      if (which === 'other') {
        this.settle(mine)
        this.revision = other.revision
      } else this.keep(mine)
    }
    this.update({ at, letter, notChosen, other: null, status: this.isConfirmed ? 'saved' : 'unsaved' })
    if (this.isConfirmed) this.askAboutNext()
    else void this.goOn()
  }

  /** The learner needs the text that was not chosen no longer. */
  forgetNotChosen(): void {
    this.update({ notChosen: null })
  }

  /** Where saving waits for something that may have happened: a connection, a new session. */
  readonly tryNow = (): void => {
    if (['offline', 'other-account', 'signed-out', 'switched-off'].includes(this.state.status)) void this.goOn()
  }

  private readonly saveBeforeLeaving = (): void => {
    if (document.visibilityState === 'hidden' && this.state.status === 'unsaved') void this.goOn()
  }

  /** The browser shows a page from its history as it was then. */
  private readonly reopen = (event: Event): void => {
    if (!(event as PageTransitionEvent).persisted || this.isAtRest) return
    this.hasOpened = false
    this.update({ status: 'opening' })
    void this.goOn()
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer)
    if (!this.isStopped) this.timer = setTimeout(() => void this.goOn(), ms)
  }

  /** Does what is next: opens the letter, or saves it. Never throws. */
  private goOn(): Promise<void> {
    if (this.running) return this.running
    if (this.isAtRest) return Promise.resolve()
    return this.alone(() => (this.hasOpened ? this.save() : this.open())).catch(() => {})
  }

  /** One request at a time. What goes wrong is in the state before it is thrown. */
  private async alone<T>(work: () => Promise<T>): Promise<T> {
    clearTimeout(this.timer)
    const done = work()
    const running = done.then(() => {}, () => {}).then(() => void (this.running = null))
    this.running = running
    try {
      return await done
    } catch (error) {
      const refused = whyRefused(error)
      this.update({ status: refused ?? 'offline' })
      // Who is refused has to come back first.
      if (!refused) this.schedule(RETRY)
      throw error
    } finally {
      await running
    }
  }

  private async open(): Promise<void> {
    let view
    try {
      view = await this.server.load()
    } catch (error) {
      // What an earlier page left is shown without the server too.
      const [latest] = this.found()
      if (this.isConfirmed && latest) this.update({ at: latest.at, letter: this.adopt(latest) })
      throw error
    }
    this.hasOpened = true
    const theirs = this.draftIn(view)
    if (!theirs) return this.close(view)

    this.found().filter(({ letter }) => isSameLetter(letter, theirs.letter)).forEach((kept) => letterBackup.drop(kept, kept.revision))
    const [latest, ...older] = this.found()
    this.remaining = older
    if (!latest) {
      this.base = theirs.revision
      this.revision = theirs.revision
      this.builtOn = {}
      return this.update({ at: theirs.at, letter: theirs.letter, status: 'saved' })
    }
    this.update({ at: latest.at, letter: this.adopt(latest) })
    if (this.meet(theirs)) await this.save()
  }

  /** What is kept here of this letter, without what another kept text goes on from. */
  private found(): FoundLetter[] {
    const all = letterBackup.find(this.place.account, { id: this.place.id })
    return all.filter((kept) => !all.some((other) => other !== kept && isAmong(other.builtOn, kept.revision)))
  }

  /** Goes on from a kept text, under the revision it has. */
  private adopt({ builtOn, letter, revision, ...kept }: FoundLetter, base = kept.base): Letter {
    this.base = base
    this.builtOn = including(builtOn, revision)
    this.revision = revision
    return letter
  }

  private async save(): Promise<void> {
    while (!this.isConfirmed) {
      const sent = this.sent()
      this.update({ status: 'saving' })
      const { kind } = await this.server.save(sent)
      if (kind === 'saved') return this.confirm(sent, sent.revision)
      if (!(await this.lookAgain(sent))) return
    }
    this.update({ status: 'saved' })
  }

  private sent(): SentLetter {
    return { base: this.base, id: this.place.id, letter: this.state.letter, revision: this.revision }
  }

  /** The server would not take the letter. Finds out why; true when it should be sent once more. */
  private async lookAgain(sent: SentLetter): Promise<boolean> {
    const view = await this.server.load()
    const theirs = this.draftIn(view)
    if (!theirs) {
      this.close(view)
      return false
    }
    if (theirs.revision === sent.base) throw new Error('The server took the letter neither as a draft nor as anything else')
    if (!isSameLetter(theirs.letter, sent.letter)) return this.meet(theirs)
    this.confirm(sent, theirs.revision)
    return true
  }

  /** Whether the server's text is one that this one goes on from. If not, the learner chooses. */
  private meet(theirs: { at: number; letter: Letter; revision: string }): boolean {
    const isFromHere = theirs.revision.startsWith(`${this.place.window}-`) || isAmong(this.builtOn, theirs.revision)
    if (theirs.revision !== this.base && !isFromHere) {
      this.update({ other: { ...theirs, from: 'server' }, status: 'other-copy' })
      return false
    }
    this.base = theirs.revision
    this.keep(this.state.letter)
    return true
  }

  /** The server has exactly this letter, under this revision. */
  private confirm(sent: SentLetter, revision: string): void {
    this.settle(sent.letter)
    this.base = revision
    this.builtOn = {}
    if (this.revision === sent.revision) {
      this.revision = revision
      this.update({ status: 'saved' })
      return this.askAboutNext()
    }
    this.update({ isKept: this.keep(this.state.letter), status: 'unsaved' })
    this.schedule(PAUSE)
  }

  /** Nothing of this text, or of what it was made from, has to be kept here any more. */
  private settle(letter: Letter): void {
    for (const kept of letterBackup.find(this.place.account, { id: this.place.id })) {
      if (isSameLetter(kept.letter, letter) || isAmong(this.builtOn, kept.revision)) letterBackup.drop(kept, kept.revision)
    }
  }

  private keep(letter: Letter): boolean {
    const { base, builtOn, revision, task } = this
    return letterBackup.keep(this.place, { base, builtOn, letter, revision, task })
  }

  /** Another text that a page left here: the learner chooses between it and the one that is saved now. */
  private askAboutNext(): void {
    const waiting = this.remaining.splice(0)
    const still = this.found().filter(({ letter, revision }) => waiting.some((kept) => kept.revision === revision) && !isSameLetter(letter, this.state.letter))
    const [kept, ...later] = still
    this.remaining = later
    if (kept) this.update({ other: { at: kept.at, from: 'browser', kept, letter: kept.letter }, status: 'other-copy' })
  }

  /** What was typed here stays in this browser unless it is what was handed in; the page shows it. */
  private close(view: null | WritingView): void {
    const now = this.letterIn(view)
    if (now) this.settle(letterOf(now))
    this.update({ status: 'closed' })
    if (!this.isStopped) this.server.closed(view)
  }

  private letterIn(view: null | WritingView): LetterView | null {
    return [view?.first, view?.second].find((letter) => letter?.id === this.place.id) ?? null
  }

  private draftIn(view: null | WritingView): { at: number; letter: Letter; revision: string } | null {
    const now = this.letterIn(view)
    return now?.state === 'draft' ? { at: now.savedAt, letter: letterOf(now), revision: now.revision } : null
  }

  /** Hands the letter in as it is now. Throws what `handIn` throws; the letter then goes on being saved. */
  async send<T extends HandInResult>(handIn: (sent: SentLetter) => Promise<T>): Promise<T | { kind: 'closed' | 'other-copy' }> {
    while (this.running) await this.running
    const result = await this.alone(async () => {
      while (!this.isAtRest) {
        const sent = this.sent()
        const answer = await handIn(sent)
        if (answer.kind === 'unchanged') return answer
        if (answer.kind === 'handed-in') {
          this.settle(sent.letter)
          this.base = this.revision
          this.update({ status: 'handed-in' })
          return answer
        }
        await this.lookAgain(sent)
      }
      return { kind: this.state.status === 'other-copy' ? ('other-copy' as const) : ('closed' as const) }
    })
    // It is a draft as before, and may have a text that is not saved yet.
    if (result.kind === 'unchanged') await this.goOn()
    return result
  }
}
