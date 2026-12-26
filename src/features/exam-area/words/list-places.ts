import { examTopicKeys } from '@/features/exam/parts'
import { examPath } from '@/features/exams/paths'
import type { ExamKey } from '@/features/exams/registry'

/**
 * The exams with a words page, and their topics in order. Where a list's words live is each exam's own business: an
 * exam that gets a words page is added here.
 */
const wordsPages: Partial<Record<ExamKey, { topics: readonly string[] }>> = {
  'dtz-b1': { topics: examTopicKeys },
}

/**
 * Where a word on an exam's list is found, from the topics the list gives it: its first topic in the exam's order, or
 * "Other topics" without one. Null for an exam without a words page.
 */
export function listPlaceOf(exam: ExamKey, topics: readonly string[]): null | string {
  const page = wordsPages[exam]
  if (!page) return null
  return examPath(exam, 'words', page.topics.find((topic) => topics.includes(topic)) ?? 'other')
}
