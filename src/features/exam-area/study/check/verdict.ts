import { z } from 'zod'

import { explained, gradeOf, gradingSchema, type Grade } from '../../writing/grade'

/**
 * The form of the AI's answer about a letter written after a study letter (#264): the grade of letter practice, with
 * every mistake marked and not only the first ten, what is good already and what to work on next.
 */
export function studySchema(letter: string) {
  const grading = gradingSchema(letter)
  return grading.extend({
    corrections: grading.shape.corrections.describe('Every real mistake, in the order of the letter, at most twenty.'),
    good: explained.describe('What this letter already does well: one or two concrete things.'),
    next: explained.describe('The one or two things to work on first when the learner writes the letter again.'),
  })
}
export type StudyVerdict = z.infer<ReturnType<typeof studySchema>>

/** What a learner gets of a check. The points are counted by our own table, as in letter practice. */
export interface StudyGrade extends Grade {
  good: StudyVerdict['good']
  next: StudyVerdict['next']
}

export const studyGradeOf = (verdict: StudyVerdict): StudyGrade => ({ ...gradeOf(verdict), good: verdict.good, next: verdict.next })
