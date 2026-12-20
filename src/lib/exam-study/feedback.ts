import { criteria, type Grade } from '@/features/exam-area/writing/grade'
import { decideRuns, labels, runProblems, type LetterKind, type Run } from './gate'

const MOST_CORRECTIONS = 3

/**
 * What the grader said about the runs that failed, for the author of a letter that is written again: the rule that a run
 * broke, the reasons of the criteria that held it back, and the corrections of the grader. Never the letter itself.
 */
export function feedbackOf(kind: LetterKind, runs: Run[]): string[] {
  const { problems } = decideRuns(kind, runs)
  if (problems.length === 0) return []
  const lines = problems.map((problem) => `${labels[kind]}, ${problem}`)
  const failing = runs.filter((run): run is Grade => !('failure' in run) && runProblems(kind, run).length > 0)
  const reasons = new Set<string>()
  for (const grade of failing) {
    for (const criterion of criteria) {
      const judged = grade.criteria.find((each) => each.criterion === criterion)
      // A B1 letter is held back by what is under B1-good; an A2 letter that comes out B1 is too rich in whatever the grader names.
      if (judged?.reason && (kind === 'a2' || judged.level !== 'B1-good')) reasons.add(`${labels[kind]}: ${criterion} is ${judged.level}: ${judged.reason.english}`)
    }
    if (kind !== 'a2') for (const { better, quote, why } of grade.corrections.slice(0, MOST_CORRECTIONS)) reasons.add(`${labels[kind]}: the grader would write "${better}" for "${quote}" (${why.english})`)
  }
  return [...lines, ...reasons]
}
