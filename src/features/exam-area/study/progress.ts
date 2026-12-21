import type { StudyLetterSummary } from '@/features/exam/study-types'

/** How many study letters there are and how many the learner has marked studied (#195). */
export type StudyProgress = { studied: number; total: number }

export const studyProgress = (letters: readonly Pick<StudyLetterSummary, 'key'>[], studied: readonly string[]): StudyProgress => ({
  studied: letters.filter(({ key }) => studied.includes(key)).length,
  total: letters.length,
})

export const studyHref = '/exam/practise/writing/study'
