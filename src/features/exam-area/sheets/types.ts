import type { Day } from '../days'
import type { KeptAnswers } from '../item-tasks/rules'
import type { AnswerKey, Said, SheetScore, Statement } from './check'
import type { SheetLook } from './looks'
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
  /** Later steps: the reasons of mistakes, the clocks, and a sheet left out of the count. */
  clocks?: Record<string, { endedAt?: string; startedAt: string }>
  /** When a change of a prepared key made this finished sheet show something else (#261). */
  keyCorrectedAt?: string
  leftOut?: boolean
  reasons?: Record<string, string>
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
}

/** A sheet as its page gets it. Before the hand-in nothing of the key is in it, only whether there is one. */
export type SheetView =
  | (SheetBase & { hasKey: boolean; state: 'answering' })
  | (SheetBase & { key: AnswerKey; said: KeptAnswers<null | Statement>; state: 'checking' })
  | (SheetBase & { attemptNumber: number; key: AnswerKey; keyCorrectedAt?: string; results: Record<string, boolean>; said: Said; score: SheetScore; state: 'finished' })

/** What became of marks that were sent. `finished`: the sheet was handed in, from this window or another. */
export type SavedMarks =
  | (KeptAnswers<Mark> & { kind: 'open'; msLeft: null; now: number })
  | { kind: 'finished' | 'gone' }

/** What became of statements of the check that were sent. `finished`: the check is over, or has not begun. */
export type SavedSaid =
  | (KeptAnswers<null | Statement> & { kind: 'open'; msLeft: null; now: number })
  | { kind: 'finished' | 'gone' }

/** What handing in and ending the check are answered with: what the sheet is now. */
export interface SheetResult {
  state: 'checking' | 'finished'
}

/** A test done before. */
export interface ListedTest {
  /** The finished sheet of the test that was finished last: its points and the parts it had. */
  last: { day: Day; parts: SheetPart[]; right: number; sheet: number; total: number }
  test: SheetTest
}

export interface OpenSheet {
  handedIn: boolean
  id: number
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

export type StartField = 'birthDate' | 'centre' | 'entry' | 'firstName' | 'name' | 'parts' | 'surname' | 'town'

export type StartResult =
  | { errors: Partial<Record<StartField, true>>; kind: 'invalid' }
  | { kind: 'begun' | 'open'; sheet: number }
  /** The test is not there, or not the learner's. */
  | { kind: 'gone' }
