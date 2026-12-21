import type { Grade } from '@/features/exam-area/writing/grade'

/**
 * The grader gate (#194): whether the grades of the site's own grader accept a study letter. A pure decision of the runs.
 * A B1 letter must grade B1 every time, its A2 version must grade A2 every time, and the letters with the variants put in
 * must still grade B1.
 */

/** A grade, or why there is none (`cut-off`, `invalid-answer`, …). */
export type Run = Grade | { failure: string }

export type LetterKind = 'a2' | 'b1' | 'variant-first' | 'variant-second'

/** How often each is graded. */
export const runsOf: Record<LetterKind, number> = { a2: 3, b1: 3, 'variant-first': 1, 'variant-second': 1 }

/** Points of 20 that every run of a B1 letter needs. */
export const B1_POINTS = 16

export interface Decision {
  passed: boolean
  /** One line for each rule that a run breaks, for the report and for the author of the letter. */
  problems: string[]
}

export const labels: Record<LetterKind, string> = {
  a2: 'A2 letter',
  b1: 'B1 letter',
  'variant-first': 'variants at their first option',
  'variant-second': 'variants at their second option',
}

const isGrade = (run: Run): run is Grade => !('failure' in run)

/** What one run breaks, in the order of the rules. */
export function runProblems(kind: LetterKind, run: Run): string[] {
  if (!isGrade(run)) return [`no grade (${run.failure})`]
  // Before the level: a letter about another task has 0 points, and that is the thing to say.
  if (run.zero === 'other-topic') return ['the grader finds the letter is not about the task']
  const wanted = kind === 'a2' ? 'A2' : 'B1'
  if (run.level !== wanted) return [`level ${run.level}, it must be ${wanted}`]
  if (kind !== 'b1') return []
  const problems: string[] = []
  if (run.points < B1_POINTS) problems.push(`${run.points} of ${run.max} points, at least ${B1_POINTS} are needed`)
  const task = run.criteria.find(({ criterion }) => criterion === 'task')
  if (task && task.level !== 'B1-good') problems.push(`the task is ${task.level}, it must be B1-good`)
  return problems
}

/** Whether the runs of one assembled letter pass. */
export function decideRuns(kind: LetterKind, runs: Run[]): Decision {
  const problems: string[] = []
  if (runs.length < runsOf[kind]) problems.push(`${runsOf[kind]} runs are needed, there ${runs.length === 1 ? 'is' : 'are'} ${runs.length}`)
  runs.forEach((run, index) => problems.push(...runProblems(kind, run).map((problem) => `run ${index + 1}: ${problem}`)))
  return { passed: problems.length === 0, problems }
}

/** Whether a study letter passes: every letter made of it. A letter without variants has no variant letters to grade. */
export function decideLetter(runs: Partial<Record<'a2' | 'b1' | 'variantFirst' | 'variantSecond', Run[]>>): Decision {
  const parts: [LetterKind, Run[] | undefined][] = [
    // Never optional: a letter that was not graded has not passed.
    ['b1', runs.b1 ?? []],
    ['a2', runs.a2 ?? []],
    ['variant-first', runs.variantFirst],
    ['variant-second', runs.variantSecond],
  ]
  const problems = parts.flatMap(([kind, graded]) => (graded ? decideRuns(kind, graded).problems.map((problem) => (problem.startsWith('run') ? `${labels[kind]}, ${problem}` : `${labels[kind]}: ${problem}`)) : []))
  return { passed: problems.length === 0, problems }
}
