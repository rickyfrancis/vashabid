import { examParts, type ExamPart } from '@/features/exam/parts'
import type { ExamItemView } from '@/features/exam/types'
import { sprechenCriteria } from '@/features/exam/scoring'
import { acceptedAnswers, listeningItems, listeningTime, minutesUnderExamConditions, type Change, type Changes, type ListeningTime } from '../item-tasks/rules'
import { EXAM_MINUTES } from '../writing/letter'

/**
 * The rules of a mock exam (#151), pure: an exam form taken as on the day. The written exam has three sections in a
 * fixed order, each with its clock, and no way back.
 */
export const mockSections = ['hoeren', 'lesen', 'schreiben'] as const
export type MockSection = (typeof mockSections)[number]

export const sectionOf = (part: ExamPart): MockSection | null =>
  part.startsWith('hoeren') ? 'hoeren' : part.startsWith('lesen') ? 'lesen' : part === 'schreiben' ? 'schreiben' : null

export const nextSection = (section: MockSection): MockSection | null => mockSections[mockSections.indexOf(section) + 1] ?? null

/** What the rules need to know of a task of the form. */
export interface FormTask {
  id: number
  items: number
  part: ExamPart
}

/** An exam item of the written exam: its number on the answer sheet, and where it is in its task. */
export interface NumberedItem {
  index: number
  number: number
  task: number
}

/** The items of Hören and Lesen in exam order, numbered from 1, as the answer sheet numbers them. */
export function numberedItems(tasks: readonly FormTask[]): NumberedItem[] {
  return tasks
    .filter(({ part }) => sectionOf(part) === 'hoeren' || sectionOf(part) === 'lesen')
    .flatMap(({ id, items }) => Array.from({ length: items }, (_, index) => ({ index, task: id })))
    .map((item, at) => ({ ...item, number: at + 1 }))
}

/** The minutes of the whole of Hören in the exam, with the time to check the answers; and the items of a whole form. */
export const HOEREN_MINUTES = 25
const HOEREN_ITEMS = 20

/** A recording of Hören in the run of the section. */
export interface HoerenStep extends ListeningTime {
  task: number
}

/**
 * The recordings in order, as listening's exam conditions time them (10 seconds to read each item before, 10 to answer
 * after). `factor` shortens the clock for tests; a recording keeps its length.
 */
export function hoerenRun(tasks: readonly Pick<FormTask, 'id' | 'part'>[], recordings: ReadonlyMap<number, number>, factor: number): HoerenStep[] {
  return tasks.flatMap(({ id, part }) => {
    const seconds = recordings.get(id)
    if (listeningItems[part] === undefined || seconds === undefined) return []
    const { answeringMs, readingMs, recordingMs } = listeningTime(part, seconds)
    return [{ answeringMs: Math.round(answeringMs * factor), readingMs: Math.round(readingMs * factor), recordingMs, task: id }]
  })
}

/**
 * How long a section lasts. Hören: its recordings with their time to read and answer, and at least the exam's 25 minutes
 * for a whole form (a part of them for fewer items). Lesen: the minutes of its tasks under exam conditions, which make 45
 * for a whole form. Schreiben: 30 minutes.
 */
export function sectionMs(section: MockSection, tasks: readonly Pick<FormTask, 'id' | 'part'>[], recordings: ReadonlyMap<number, number>, factor: number): number {
  const ofSection = tasks.filter(({ part }) => sectionOf(part) === section)
  if (section === 'schreiben') return Math.round(EXAM_MINUTES * 60_000 * factor)
  if (section === 'lesen') return Math.round(ofSection.reduce((sum, { part }) => sum + (minutesUnderExamConditions[part] ?? 0), 0) * 60_000 * factor)
  const run = hoerenRun(ofSection, recordings, factor)
  const runMs = run.reduce((sum, step) => sum + step.readingMs + step.recordingMs + step.answeringMs, 0)
  const items = ofSection.reduce((sum, { part }) => sum + (listeningItems[part] ?? 0), 0)
  return Math.max(runMs, Math.round(((HOEREN_MINUTES * 60_000 * items) / HOEREN_ITEMS) * factor))
}

/** Whether a form's tasks have every part with its full number: only then do points come to a level. */
export const isWholeForm = (tasks: readonly Pick<FormTask, 'part'>[]): boolean =>
  (Object.keys(examParts) as ExamPart[]).every((part) => tasks.filter((task) => task.part === part).length === examParts[part].tasksPerForm)

/** An item of the open section, with what the rules need to know of its task. */
export interface SectionItem extends NumberedItem {
  item: ExamItemView
  part: ExamPart
  /** How many ads or statements there are to match. */
  targets: number
}

/** Of what the browser sends, the answers that can be ones to the items of the open section, by their number. */
export function cleanMockChanges(sent: unknown, items: readonly SectionItem[]): Changes {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
  return Object.fromEntries(
    items.flatMap(({ item, number, part, targets }) => {
      const { answer, at } = ((sent as Record<string, unknown>)[number] ?? {}) as Partial<Change>
      if (answer === undefined || !Number.isSafeInteger(at) || at! <= 0) return []
      return answer === null || acceptedAnswers(item, { part, targets }).includes(answer) ? [[String(number), { answer, at: at! }]] : []
    }),
  )
}

/** The criteria of the whole Sprechen that each part done alone is graded in too (#149); pronunciation is not. */
const languageOfSprechen = ['correctness', 'fluency', 'vocabulary'] as const
const languageMax = languageOfSprechen.reduce((sum, criterion) => sum + sprechenCriteria[criterion], 0)

/** The most points an AI gives a part done alone (#151): the tasks of its steps, and the language. */
export const spokenPartMax = {
  'sprechen-1': sprechenCriteria['1A'] + sprechenCriteria['1B'] + languageMax,
  'sprechen-2': sprechenCriteria['2A'] + sprechenCriteria['2B'] + languageMax,
} as const

/** The most points of parts 1 and 2 done alone together: part 3 and pronunciation need a partner or an examiner. */
export const ALONE_MAX = sprechenCriteria['1A'] + sprechenCriteria['1B'] + sprechenCriteria['2A'] + sprechenCriteria['2B'] + languageMax

/**
 * The tasks of a form that a learner does alone, with recordings: part 1, and A's task of part 2, the first of its two,
 * as with a partner. B's task and part 3 need somebody else.
 */
export function aloneTasks<Task extends { id: number; part: string }>(tasks: readonly Task[]): (Task & { part: 'sprechen-1' | 'sprechen-2' })[] {
  return (['sprechen-1', 'sprechen-2'] as const).flatMap((part) => {
    const first = tasks.find((task) => task.part === part)
    return first ? [{ ...first, part }] : []
  })
}

/**
 * Parts 1 and 2 together, from the points of each criterion of each part's grade: the tasks of both, and the language
 * once, as the exam grades it once, the mean of the two parts, down to half a point as the exam gives them.
 */
export function alonePoints(parts: readonly (readonly { criterion: string; points: number }[])[]): number {
  const pointsOf = (criterion: string) => parts.map((criteria) => criteria.find((each) => each.criterion === criterion)?.points ?? 0)
  const tasks = parts.flat().filter(({ criterion }) => !(languageOfSprechen as readonly string[]).includes(criterion)).reduce((sum, { points }) => sum + points, 0)
  const language = languageOfSprechen.reduce((sum, criterion) => {
    const each = pointsOf(criterion)
    return sum + Math.floor((each.reduce((all, points) => all + points, 0) / each.length) * 2) / 2
  }, 0)
  return tasks + language
}
