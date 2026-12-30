import { isSameLetter, type Letter } from './letter'
import { including, isAmong, letterBackup, newWindow, type FoundLetter, type Place, type Revisions } from './letter-backup'
import { whyRefused } from './requests'
import type { HandInResult, LetterView, RefusedWhy, SaveResult, SentLetter, WritingView } from './types'

/** After the last key, in milliseconds. */
const PAUSE = 1_500
/** Until the next try without a connection. */
const RETRY = 5_000

/**
 * `opening`: it is being read anew, and nobody may type yet. `unreachable`: that failed, and it is tried again.
 * `unsaved`: there is something that is not sent yet. `other-copy`: the server has another text, and the learner has to
 * choose. `not-taken`: the server can't store this text. `closed`: it is no draft any more.
 */
export type KeepStatus =
  | 'closed'
  | 'handed-in'
  | 'not-taken'
  | 'offline'
  | 'opening'
  | 'other-copy'
  | 'saved'
  | 'saving'
  | 'unreachable'
  | 'unsaved'
  | RefusedWhy

/** Where the text on the page comes from: typed here, taken over from what another page left here, or as it is saved. */
export type TextOrigin = 'here' | 'kept' | 'saved'

/** The server's text, when it is neither this one nor one that this one goes on from. */
export interface OtherText {
  at: number
  from: 'server'
  letter: Letter
  revision: string
}

/** What another page left in this browser, beside the text on this page. */
export interface OfferedText {
  at: number
  kept: FoundLetter
  letter: Letter
}

export interface KeeperState {
  /** When the letter was last changed. */
  at: number
  /** Whether what is not saved will still be in this browser when the page is gone. */
  isKept: boolean
  /** Whether the letter has been read since the page was opened: until then nobody may change it. */
  isRead: boolean
  /** Whether this window has a text that the server does not have yet. */
  isUnsaved: boolean
  letter: Letter
  /** The text that was not chosen, to copy something from. */
  notChosen: Letter | null
  /** Another text that a page left here; it waits beside the editor. */
  offered: null | OfferedText
  origin: TextOrigin
  other: null | OtherText
  status: KeepStatus
}

interface Connection {
  /** It is no draft any more: the page should go on to what it is now. */
  closed: (view: null | WritingView) => void
  load: () => Promise<null | WritingView>
  save: (sent: SentLetter) => Promise<SaveResult>
}

/** Where nothing is sent until something has changed: the learner or the account has to do something first. */
const WAITS = ['not-taken', 'offline', 'other-account', 'signed-out', 'switched-off', 'unreachable']

const letterOf = ({ plan, text }: Letter): Letter => ({ plan, text })

/**
 * Keeps a letter saved while it is written.
 *
 * Every text gets a revision: the name of this window and a number. A save names the last revision the server confirmed,
 * and the server stores it only on that one. If it has another, because the answer to an earlier save got lost, the
 * letter is read again: a revision from here is gone on from, however long ago it was sent; any other is the work of
 * another window, and then the learner chooses.
 *
 * What the server has not confirmed is in this browser (`letterBackup`), under this window, and only what was typed here.
 * It goes when the server has exactly that text, or one that was made from it, or when the learner chooses another.
 * Reading the letter anew never puts anything over a text that was typed here: another text is a choice for the learner.
 * One request runs at a time.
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
  /** What other pages left here, to be offered once this text is saved. */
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
    this.state = {
      at: draft.savedAt,
      isKept: true,
      isRead: false,
      isUnsaved: false,
      letter: letterOf(draft),
      notChosen: null,
      offered: null,
      origin: 'saved',
      other: null,
      status: 'opening',
    }
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly current = () => this.state

  /** Tells the page only of what has changed, so that nothing is said twice. */
  /** What it says of the text that is not saved follows from the revisions, which change before. */
  private update(change: Partial<Omit<KeeperState, 'isUnsaved'>>): void {
    const next: KeeperState = { ...this.state, ...change, isUnsaved: !this.isConfirmed }
    if ((Object.keys(next) as (keyof KeeperState)[]).every((key) => this.state[key] === next[key])) return
    this.state = next
    this.listeners.forEach((listener) => listener())
  }

  private get isConfirmed(): boolean {
    return this.revision === this.base
  }

  private isOwn(revision: string): boolean {
    return revision.startsWith(`${this.place.window}-`)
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
    window.addEventListener('storage', this.checkOffered)
    document.addEventListener('visibilitychange', this.saveBeforeLeaving)
    void this.goOn()
  }

  stop(): void {
    this.isStopped = true
    clearTimeout(this.timer)
    window.removeEventListener('online', this.tryNow)
    window.removeEventListener('focus', this.tryNow)
    window.removeEventListener('pageshow', this.reopen)
    window.removeEventListener('storage', this.checkOffered)
    document.removeEventListener('visibilitychange', this.saveBeforeLeaving)
    if (this.hasOpened && !this.isConfirmed) void this.goOn()
  }

  change(letter: Letter): void {
    const { status } = this.state
    if (this.isAtRest || !this.state.isRead) return
    this.typed()
    const goesOn = ['not-taken', 'saved', 'saving'].includes(status)
    this.update({ at: Date.now(), isKept: this.keep(letter), letter, origin: 'here', status: goesOn ? 'unsaved' : status })
    if (this.state.status === 'unsaved') this.schedule(PAUSE)
  }

  /** The text is this window's own from now on, and goes on from the one it was. */
  private typed(): void {
    if (!this.isConfirmed && !this.isOwn(this.revision)) this.builtOn = including(this.builtOn, this.revision)
    this.count += 1
    this.revision = `${this.place.window}-${this.count}`
  }

  /** Goes on with one of two texts. The other one stays on the page to be copied. */
  choose(which: 'mine' | 'other'): void {
    const { at: changed, letter: mine, other } = this.state
    if (!other) return
    this.base = other.revision
    if (which === 'other') {
      this.settle(mine)
      this.revision = other.revision
      this.update({ at: other.at, letter: other.letter, notChosen: mine, origin: 'saved', other: null, status: 'saved' })
      return this.askAboutNext()
    }
    // Chosen here: it is this window's text now.
    this.typed()
    this.update({ at: changed, isKept: this.keep(mine), notChosen: other.letter, origin: 'here', other: null, status: 'unsaved' })
    void this.goOn()
  }

  /** Goes on with the text beside the editor; the one on the page stays to be copied. */
  takeOffered(): void {
    const { letter: mine, offered } = this.state
    if (!offered || this.isAtRest) return
    if (this.isOwn(this.revision) && !this.isConfirmed) letterBackup.drop(this.place, this.revision)
    const letter = this.adopt(offered.kept, this.base)
    this.update({ at: offered.at, letter, notChosen: mine, offered: null, origin: 'kept', status: 'unsaved' })
    void this.goOn()
  }

  /** The learner needs the text beside the editor no longer. */
  forgetOffered(): void {
    const { offered } = this.state
    if (!offered) return
    letterBackup.drop(offered.kept, offered.kept.revision)
    this.update({ offered: null })
    this.askAboutNext()
  }

  /** The learner needs the text that was not chosen no longer. */
  forgetNotChosen(): void {
    this.update({ notChosen: null })
  }

  /** Where saving waits for something that may have happened: a connection, a new session. */
  readonly tryNow = (): void => {
    if (WAITS.includes(this.state.status) && this.state.status !== 'not-taken') void this.goOn()
  }

  /** Saves before the page may go; tries again what waits when it is shown again, as after signing in in another tab. */
  private readonly saveBeforeLeaving = (): void => {
    if (document.visibilityState === 'hidden') {
      if (this.state.status === 'unsaved') void this.goOn()
    } else this.tryNow()
  }

  /** The browser shows a page from its history as it was then. */
  private readonly reopen = (event: Event): void => {
    if (!(event as PageTransitionEvent).persisted || this.isAtRest) return
    this.hasOpened = false
    this.update({ isRead: false, status: 'opening' })
    void this.goOn()
  }

  /** Another window has saved or deleted the text beside the editor. */
  private readonly checkOffered = (): void => {
    const { offered } = this.state
    if (offered && !this.isStillKept(offered.kept)) {
      this.update({ offered: null })
      this.askAboutNext()
    }
  }

  private isStillKept({ revision, window }: FoundLetter): boolean {
    return letterBackup.find(this.place.account, { id: this.place.id }).some((kept) => kept.window === window && kept.revision === revision)
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer)
    if (!this.isStopped) this.timer = setTimeout(() => void this.goOn(), ms)
  }

  /**
   * Does what is next: opens the letter, or saves it. Never throws. A letter that is not read comes next after what runs
   * now, unless that ends in waiting: the page never stays unread with nothing that will read it.
   */
  private goOn(): Promise<void> {
    if (this.running) {
      if (this.hasOpened) return this.running
      return this.running.then(() => (this.hasOpened || WAITS.includes(this.state.status) ? undefined : this.goOn()))
    }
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
      this.update({ status: refused ?? (this.hasOpened ? 'offline' : 'unreachable') })
      // Who is refused has to come back first.
      if (!refused) this.schedule(RETRY)
      throw error
    } finally {
      await running
    }
  }

  private async open(): Promise<void> {
    const view = await this.server.load().catch((error) => {
      // Without a connection, the installed app shows this page from its cache (#169): what was typed here stays on this device,
      // so the learner goes on with it. Whatever the server has meanwhile is met when the connection is back (`save`).
      const others = this.found().filter((kept) => kept.window !== this.place.window)
      const [latest] = whyRefused(error) || (this.isOwn(this.revision) && !this.isConfirmed) ? [] : others
      if (!latest) throw error
      this.hasOpened = true
      this.remaining = others.slice(1)
      this.update({ at: latest.at, isRead: true, letter: this.adopt(latest), origin: 'kept', status: 'offline' })
      throw error
    })
    this.hasOpened = true
    const theirs = this.draftIn(view)
    if (!theirs) {
      this.update({ isRead: true })
      return this.close(view)
    }
    // What the server has needs keeping nowhere.
    this.found().filter(({ letter }) => isSameLetter(letter, theirs.letter)).forEach((kept) => letterBackup.drop(kept, kept.revision))
    // Not what this page was made from, but what it goes on with: taken over and not saved yet, that is among them (#260).
    const others = this.found().filter((kept) => kept.window !== this.place.window && (kept.revision === this.revision || !isAmong(this.builtOn, kept.revision)))

    if (this.isOwn(this.revision) && !this.isConfirmed) {
      // Typed here before the page went away for a while: it stays, whatever is newer elsewhere.
      this.remaining = others
      this.update({ isRead: true })
      if (isSameLetter(theirs.letter, this.state.letter)) return this.confirm(this.sent(), theirs.revision)
      if (this.meet(theirs)) await this.save()
      return
    }
    // A text that goes on from what the server has is taken over; any other one waits beside the editor.
    const [latest, ...older] = others
    const goesOn = latest && (latest.base === theirs.revision || isAmong(latest.builtOn, theirs.revision) || theirs.revision.startsWith(`${latest.window}-`))
    this.remaining = goesOn ? older : others
    if (!goesOn) {
      this.base = theirs.revision
      this.revision = theirs.revision
      this.builtOn = {}
      this.update({ at: theirs.at, isRead: true, letter: theirs.letter, origin: 'saved', status: 'saved' })
      return this.askAboutNext()
    }
    this.update({ at: latest.at, isRead: true, letter: this.adopt(latest), origin: 'kept' })
    if (this.meet(theirs)) await this.save()
  }

  /** What is kept here of this letter, without what another kept text goes on from. */
  private found(): FoundLetter[] {
    const all = letterBackup.find(this.place.account, { id: this.place.id })
    return all.filter((kept) => !all.some((other) => other !== kept && isAmong(other.builtOn, kept.revision)))
  }

  /** Goes on from a text that another page kept, under the revision it has there. Nothing is written under this window. */
  private adopt({ builtOn, letter, revision, ...kept }: FoundLetter, base = kept.base): Letter {
    this.base = base
    this.builtOn = including(builtOn, revision)
    this.revision = revision
    return letter
  }

  private async save(): Promise<void> {
    while (!this.isConfirmed) {
      const sent = this.sent()
      // While it waits for something, the page goes on saying so.
      if (!WAITS.includes(this.state.status)) this.update({ status: 'saving' })
      const { kind } = await this.server.save(sent)
      if (kind === 'saved') return this.confirm(sent, sent.revision)
      if (kind === 'not-taken') return this.update({ status: 'not-taken' })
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
    if (theirs.revision === sent.base) {
      // It took neither, so it will never take this one.
      this.update({ status: 'not-taken' })
      return false
    }
    if (!isSameLetter(theirs.letter, sent.letter)) return this.meet(theirs)
    this.confirm(sent, theirs.revision)
    return true
  }

  /** Whether the server's text is one that this one goes on from. If not, the learner chooses. */
  private meet(theirs: OtherText): boolean {
    const isFromHere = this.isOwn(theirs.revision) || isAmong(this.builtOn, theirs.revision)
    if (theirs.revision !== this.base && !isFromHere) {
      this.update({ other: theirs, status: 'other-copy' })
      return false
    }
    this.base = theirs.revision
    this.update({ isKept: this.keep(this.state.letter) })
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

  /**
   * Nothing of this text, or of what it was made from, has to be kept here any more. What the page goes on with stays
   * where it is another text: taken over, it is among what this one was made from, and kept where the earlier page left
   * it (#260). That is so where the letter closes, and where it was taken while a save was on its way.
   */
  private settle(letter: Letter): void {
    for (const kept of letterBackup.find(this.place.account, { id: this.place.id })) {
      if (isSameLetter(kept.letter, letter) || (kept.revision !== this.revision && isAmong(this.builtOn, kept.revision))) letterBackup.drop(kept, kept.revision)
    }
  }

  /** Keeps a text that was typed here, under this window. A text taken over is kept where it was. */
  private keep(letter: Letter): boolean {
    const { base, builtOn, revision, task } = this
    if (!this.isOwn(revision)) return true
    return letterBackup.keep(this.place, { base, builtOn, letter, revision, task })
  }

  /** Another text that a page left here waits beside the editor, the newest first. */
  private askAboutNext(): void {
    if (this.state.offered) return
    const waiting = this.remaining.splice(0).filter((kept) => this.isStillKept(kept) && !isSameLetter(kept.letter, this.state.letter))
    const [kept, ...later] = waiting
    this.remaining = later
    if (kept) this.update({ offered: { at: kept.at, kept, letter: kept.letter } })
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

  private draftIn(view: null | WritingView): null | OtherText {
    const now = this.letterIn(view)
    return now?.state === 'draft' ? { at: now.savedAt, from: 'server', letter: letterOf(now), revision: now.revision } : null
  }

  /**
   * Has what is typed saved now, as before an answer sheet is handed in, which hands in the stored letter (#260). False
   * when the server does not have it. A closed letter takes no more, so it is true then: words that stayed behind are in
   * the browser's own copy.
   */
  async flush(): Promise<boolean> {
    while (this.running) await this.running
    if (!this.isConfirmed) await this.goOn()
    while (this.running) await this.running
    return this.state.status === 'closed' || (this.isConfirmed && this.state.status !== 'other-copy')
  }

  /** Hands the letter in as it is now. Throws what `handIn` throws; the letter then goes on being saved. */
  async send<T extends HandInResult>(handIn: (sent: SentLetter) => Promise<T>): Promise<T | { kind: 'closed' | 'other-copy' }> {
    while (this.running) await this.running
    const result = await this.alone(async () => {
      while (!this.isAtRest) {
        const sent = this.sent()
        const answer = await handIn(sent)
        if (answer.kind === 'unchanged') return answer
        if (answer.kind === 'not-taken') {
          this.update({ status: 'not-taken' })
          return answer
        }
        if (answer.kind === 'handed-in') {
          this.settle(sent.letter)
          this.base = this.revision
          this.update({ status: 'handed-in' })
          return answer
        }
        await this.lookAgain(sent)
        if (this.state.status === 'not-taken') return { kind: 'not-taken' } as T
      }
      return { kind: this.state.status === 'other-copy' ? ('other-copy' as const) : ('closed' as const) }
    })
    // It is a draft as before, and may have a text that is not saved yet.
    if (result.kind === 'unchanged') await this.goOn()
    return result
  }
}
