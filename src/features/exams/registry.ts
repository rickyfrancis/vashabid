/** The exams the site offers (#212). Their keys are stored in data: never rename one. */
export const examKeys = ['dtz-b1', 'lid'] as const
export type ExamKey = (typeof examKeys)[number]

export interface Exam {
  key: ExamKey
  /** Short name, as learners say it. German: shown with lang="de". */
  name: string
  /** The address of the exam's home, without the locale. */
  home: string
}

export const exams: Readonly<Record<ExamKey, Exam>> = {
  'dtz-b1': { key: 'dtz-b1', name: 'DTZ B1', home: '/exams/dtz-b1' },
  lid: { key: 'lid', name: 'Leben in Deutschland', home: '/exams/lid' },
}

export function isExamKey(value: unknown): value is ExamKey {
  return typeof value === 'string' && (examKeys as readonly string[]).includes(value)
}
