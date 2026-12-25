import type { StudyLetterSummary } from '@/features/exam/study-types'
import { examPath } from '@/features/exams/paths'

/** How many study letters there are and how many the learner has marked studied (#195). */
export type StudyProgress = { studied: number; total: number }

export const studyProgress = (letters: readonly Pick<StudyLetterSummary, 'key'>[], studied: readonly string[]): StudyProgress => ({
  studied: letters.filter(({ key }) => studied.includes(key)).length,
  total: letters.length,
})

/** The study pages sit under Practise's Learning tab (#206). */
export const learningHref = examPath('dtz-b1', 'practise', 'learning')
export const writingHref = `${learningHref}/writing`
export const strategyHref = `${writingHref}/how`
export const letterHref = (key: string) => `${writingHref}/letters/${key}`
