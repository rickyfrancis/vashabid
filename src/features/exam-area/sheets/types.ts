import type { Day } from '../days'
import type { GradingOffer, LetterView, WritingView } from '../writing/types'
import type { KeptAnswers } from '../item-tasks/rules'
import type { AnswerKey, Said, SheetScore, Statement } from './check'
import type { ClockedPart, Clocks } from './clock'
import type { LetterChoice, LetterTaskText } from './letter-task'
import type { SheetLook } from './looks'
import type { TeilOverTime } from './over-time'
import type { ReasonCount, Reasons } from './reasons'
import type { Mark } from './pen'
import type { SourceKind } from './source'
import type { SheetPart } from './table'

/** What is typed once, kept in the exam profile and put on the head of every new sheet; empty strings where not typed. */
export interface SheetDetails {
  birthDate: '' | Day
  centre: string
  firstName: string
  surname: string
}

export interface SheetHeader extends SheetDetails {
  town: string
}

/**
 * The `sheet` JSON of an attempt of kind `sheet`, what belongs to an answer sheet alone. The answers themselves, when
 * each was given and what was right are the attempt's own fields. Later steps (#255) add what is optional here, and
 * each write merges into what is stored, so that nothing they keep is lost.
 */
export interface SheetData {
  /** The boxes filled in, by number. */
  filled: Record<string, readonly string[]>
  handedInAt: null | string
  /** The head as it was when the sheet was begun. */
  header: SheetHeader
  look: SheetLook
  parts: SheetPart[]
  /** What was said in the check, by number, and when; null for a statement taken back. */
  said: Record<string, null | Statement>
  saidAt: Record<string, number>
  signedAt: null | string
  /** The numbers flagged as unsure. */
  unsure: number[]
  /** Seconds into the video when each number was answered (#257); none for one answered with the player not running. */
  videoAt?: Record<string, number>
  /** Set where the sheet has the exam clock (#260): the parts that are begun, by the server's clock. */
  clocks?: Clocks
  /** Schreiben (#260): the letter tasks as they were pasted, and the box A or B. The letter itself is a submission. */
  letter?: { chosen: LetterChoice | null; tasks: LetterTaskText[] }
  /** When a change of a prepared key made this finished sheet show something else (#261). */
  keyCorrectedAt?: string
  /** The learner does not want this finished sheet counted (#259). */
  leftOut?: boolean
  /** Why a wrong answer of the finished sheet was wrong, by number, as the learner says (#259). */
  reasons?: Reasons
}

export type SheetState = 'answering' | 'checking' | 'finished'

export interface SheetTest {
  address: string
  id: number
  name: string
  /** Prepared by an admin: the learner can not change its key. */
  prepared: boolean
  source: SourceKind
  /** A prepared test an admin took from the list: no new sheet of it is begun (#261). */
  unlisted?: true
  videoId: null | string
}

/** A test an admin prepared, as the start page offers it (#261): nothing of its key. */
export interface PreparedOffer {
  parts: SheetPart[]
  test: SheetTest
}

interface SheetBase {
  header: SheetHeader & { day: Day }
  id: number
  look: SheetLook
  /** The crossed and filled boxes and the unsure flags, by number. */
  marks: KeptAnswers<Mark>
  /** Seven digits. */
  number: string
  parts: SheetPart[]
  signedAt: null | string
  test: SheetTest
  /** What is left of each part that has a clock, null where it is not begun; only of a sheet with the exam clock (#260). */
  clocks?: ClocksLeft
  /** Schreiben (#260), where the sheet has it. */
  writing?: SheetWriting
}

/** Milliseconds left of each part of a sheet that has a clock; null where it is not begun. */
export type ClocksLeft = Partial<Record<ClockedPart, null | number>>

/** The letter of a sheet (#260): the pasted tasks, the box A or B, and the letter as the pages of writing have it. */
/** The letter of a sheet as the page that keeps it reads it: with the box that stands, A or B. */
export type SheetLetterView = WritingView & { chosen: LetterChoice | null }

export interface SheetWriting {
  /** Whose letter it is, as the page's requests name it. */
  account: number
  chosen: LetterChoice | null
  letter: LetterView
  /** Whether it can be graded; asked about only once the sheet is handed in. */
  offer: GradingOffer
  tasks: LetterTaskText[]
  /** The topics a correction can be about; empty when none may get one. */
  topics: WritingView['topics']
}

/** A sheet as its page gets it. Before the hand-in nothing of the key is in it, only whether there is one. */
export type SheetView =
  | (SheetBase & { hasKey: boolean; state: 'answering' })
  | (SheetBase & { key: AnswerKey; said: KeptAnswers<null | Statement>; state: 'checking' })
  | (SheetBase & {
      /** The reasons of all finished sheets that are not left out, counted. */
      allReasons: ReasonCount[]
      attemptNumber: number
      /** The Teile it tried for the first time, which count; none for a repeat as a whole. */
      firstParts: SheetPart[]
      key: AnswerKey
      keyCorrectedAt?: string
      leftOut: boolean
      reasons: Reasons
      results: Record<string, boolean>
      said: Said
      /** Whether its letter was a first try (#260); null where none was written. */
      schreibenFirst?: boolean | null
      score: SheetScore
      state: 'finished'
    })

/** What became of marks that were sent. `finished`: the sheet was handed in, from this window or another. */
export type SavedMarks =
  | (KeptAnswers<Mark> & { clocks?: ClocksLeft; kind: 'open'; msLeft: null; now: number })
  | { kind: 'finished' | 'gone' }

/** What became of statements of the check that were sent. `finished`: the check is over, or has not begun. */
export type SavedSaid =
  | (KeptAnswers<null | Statement> & { kind: 'open'; msLeft: null; now: number })
  | { kind: 'finished' | 'gone' }

/** What handing in and ending the check are answered with: what the sheet is now. `choose`: cross A or B first (#260). */
export interface SheetResult {
  state: 'checking' | 'choose' | 'finished'
}

/** A test done before. */
export interface ListedTest {
  /** The finished sheet of the test that was finished last: its points and the parts it had. */
  last: { day: Day; letter?: true; parts: SheetPart[]; right: number; sheet: number; total: number }
  /** The letter tasks that were pasted for the test (#260), for a repeat. */
  letterTasks?: LetterTaskText[]
  test: SheetTest
}

/** The letter of a sheet that was thrown away (#260): which, so that the browser drops what it kept of it. */
export interface ThrownLetter {
  account: number
  letter: number
}

export interface OpenSheet {
  handedIn: boolean
  id: number
  /** It has Schreiben (#260). */
  letter?: true
  parts: SheetPart[]
  test: SheetTest
}

export interface SheetStartPage {
  details: SheetHeader
  open: OpenSheet[]
  /** The prepared tests that are on the list. */
  prepared?: PreparedOffer[]
  tests: ListedTest[]
}

/** A finished sheet on the Results page (#259). */
export interface ListedSheet {
  day: Day
  /** The Teile it tried for the first time, which count; none for a repeat as a whole. */
  firstParts: SheetPart[]
  id: number
  /** The learner has left it out of everything that counts. */
  leftOut: boolean
  /** Schreiben was picked for it (#260). */
  letter?: boolean
  parts: SheetPart[]
  right: number
  /** Its letter, where one was written: whether that was a first try, and its points of 20 once it has any. */
  schreiben?: null | { first: boolean; points: null | number }
  test: SheetTest
  total: number
}

export interface SheetResults {
  /** The finished sheets, the newest day first. */
  sheets: ListedSheet[]
  /** How the Teile went over time, from first tries that are not left out. */
  teile: TeilOverTime[]
}

export type StartField = 'birthDate' | 'centre' | 'entry' | 'firstName' | 'letter' | 'name' | 'parts' | 'surname' | 'town'

export type StartResult =
  | { errors: Partial<Record<StartField, true>>; kind: 'invalid' }
  | { kind: 'begun' | 'open'; sheet: number }
  /** The test is not there, or not the learner's. */
  | { kind: 'gone' }
