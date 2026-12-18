import type { ExamPart, ExamTopic, LevelArea } from '@/features/exam/parts'
import type { ExamExplanation, ExamItemView } from '@/features/exam/types'
import type { KeptAnswers } from '../item-tasks/rules'
import type { CheckedItem } from '../item-tasks/types'
import type { PaperResult } from '../results/paper'
import type { ReadingText } from '../reading/types'
import type { LetterView } from '../writing/types'
import type { HoerenStep, MockSection } from './rules'

/** Why a form can't be taken as a mock exam: a part is missing or not given to learners, or a recording is missing. */
export type Unavailable = 'incomplete' | 'no-audio'

/** A form as the exam area lists it. `done`: how many mocks of it are closed. */
export interface MockFormListing {
  done: number
  number: number
  status: 'available' | Unavailable
  title: string
}

/** An exam item of the written exam; `number` is its number on the answer sheet, `index` its place in its task. */
export interface MockItem extends ExamItemView {
  index: number
  number: number
}

/** A task of Hören or Lesen as the page of a section shows it: nothing of its answers, transcript or title. */
export interface MockTask {
  /** Hören 4: the statement of the example, shown solved. */
  example: null | { statement: string }
  id: number
  items: MockItem[]
  part: ExamPart
  situation: null | string
  /** Hören 4: the statements to match. */
  statements: string[]
  /** Lesen: the texts, ready to read. */
  texts: ReadingText[]
}

/** A letter task of Schreiben, A or B. */
export interface MockLetterTask {
  id: number
  points: string[]
  situation: string
  topic: ExamTopic
}

interface SectionBase {
  form: { number: number; title: string }
  id: number
  /** The clock of the section, by the server. */
  msLeft: number
}

/** An open section of the written exam. */
export type MockSectionView =
  | (SectionBase & KeptAnswers & {
      /** The recordings in order, with their times; the tasks whose recording has begun to play. */
      played: number[]
      run: HoerenStep[]
      section: 'hoeren'
      tasks: MockTask[]
    })
  | (SectionBase & KeptAnswers & { section: 'lesen'; tasks: MockTask[] })
  | (SectionBase & {
      /** The account the page is made for, as the letter keeps it in the browser under it. */
      account: number
      /** The letter, once a task is chosen, and its task. */
      letter: LetterView | null
      letterTask: null | number
      section: 'schreiben'
      /** Task A and task B, or none in a form without Schreiben. */
      tasks: MockLetterTask[]
    })

/** An item after the written exam: what was given, what is right and why, as in practice. */
export interface ReviewedItem extends CheckedItem {
  item: MockItem
  number: number
  part: ExamPart
  prompt: null | string
  /** What a match item is matched to: the statements or the ads. */
  targets: string[]
  /** The passage of the text or transcript that proves the answer, if one can be found. */
  proof: null | string
}

/** How Schreiben came to its points, or why it has none yet. */
export type SchreibenScore =
  /** `byAi`: false for a letter too short to be read, which our rules give 0 points without AI. */
  | { byAi: boolean; kind: 'graded'; points: number }
  | { kind: 'grading' }
  /** The form has no Schreiben. */
  | { kind: 'none' }
  /** No task was chosen: as in the exam, that is 0 points. */
  | { kind: 'not-written' }
  /** `paper`: the mock was done on the printed answer sheet. */
  | { kind: 'open'; why: 'failed' | 'no-ai' | 'paper' }
  | { kind: 'typed'; points: number }

/** A part of Sprechen recorded alone (#151), with #149's recordings, and how far it is. */
export interface SpokenPart {
  part: 'sprechen-1' | 'sprechen-2'
  /** Its points by the criteria an AI can judge from a transcript; null until it has a grade. */
  points: null | number
  state: 'draft' | 'done' | 'failed' | 'not-begun' | 'running' | 'waiting'
  task: number
}

/**
 * Sprechen alone: parts 1 and 2 recorded, each graded by AI. Part 3 needs a partner, and pronunciation a listener, so
 * this is never Sprechen's points: at most `ALONE_MAX` of 100.
 */
export interface SprechenAlone {
  parts: SpokenPart[]
  /** Parts 1 and 2 together; null until both have a grade. */
  points: null | number
}

/** A closed mock exam, with its result in the official form. */
export interface MockResultView {
  /** Sprechen alone; null for a form without parts 1 and 2. */
  alone: null | SprechenAlone
  attemptNumber: number
  day: string
  form: { number: number; title: string }
  /** Whether the form has the tasks of Sprechen, to do with a partner. */
  hasSprechen: boolean
  id: number
  /** Only a whole form's points come to levels. */
  isWhole: boolean
  items: ReviewedItem[]
  letter: { model: null | { explanation: ExamExplanation | null; text: string }; task: MockLetterTask; text: string } | null
  points: Record<LevelArea, null | number> & { hoerenLesenMax: number }
  /** Levels, the overall result and what is missing; null for a form that is not whole. */
  result: null | PaperResult
  schreiben: SchreibenScore
  /** Of Sprechen: the points, or null while it is not done. */
  sprechen: null | number
  /** Another mock of the form is open: no items and no letter (its task is the form's) until it closes (#151). */
  withheld: boolean
}

/** The answer sheet of a form to print, and to type its marks in from. */
export interface MockSheet {
  form: { number: number; title: string }
  hasSchreiben: boolean
  items: { choices: string[]; number: number; part: ExamPart }[]
}

/** A closed mock as the results list it. */
export type MockListed = Pick<MockResultView, 'attemptNumber' | 'day' | 'form' | 'id' | 'isWhole' | 'points' | 'result'>

export type MockView = { kind: 'result'; result: MockResultView } | ({ kind: 'section' } & MockSectionView)

export type { MockSection }
