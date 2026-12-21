import type { StudyProgress } from '../study/progress'
import { writingHref } from '../study/progress'

/** What Schreiben has to learn from (#206): the study letters and the strategy page of the part. */
export type WritingMaterial = { letters: StudyProgress; strategy: boolean }
export type LearningMaterial = { schreiben: WritingMaterial }

/**
 * The exam's parts that can have learning material, in order. A part is added here with its own material; one without
 * material is not shown.
 */
const learningParts = [
  { has: ({ schreiben }: LearningMaterial) => schreiben.letters.total > 0 || schreiben.strategy, href: writingHref, label: 'Schreiben', material: 'schreiben' as const },
]

export const partsWithMaterial = (material: LearningMaterial) =>
  learningParts.filter((part) => part.has(material)).map(({ href, label, material: key }) => ({ href, label, ...material[key] }))
