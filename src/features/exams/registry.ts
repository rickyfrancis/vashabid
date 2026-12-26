/** The exams the site offers (#212). Their keys are stored in data: never rename one. */
export const examKeys = ['dtz-b1', 'lid'] as const
export type ExamKey = (typeof examKeys)[number]

/** One place of an exam's own navigation (#216). */
export interface ExamTab {
  key: string
  /** Below the exam's home: '' for the home itself; `#id` for a place on the home. */
  path: string
  /** For a tab that leads to a place on the home: the pages below this segment are under it. */
  covers?: string
  /** The message key of its name, in each navigation's own messages. */
  label: 'cards' | 'overview' | 'practise' | 'quiz' | 'results' | 'test' | 'today' | 'words'
  icon: 'book' | 'calendar' | 'chart' | 'clipboard' | 'dumbbell' | 'landmark' | 'layers' | 'question'
}

export interface Exam {
  key: ExamKey
  /** Short name, as learners say it. German: shown with lang="de". */
  name: string
  /** The address of the exam's home, without the locale. */
  home: string
  /** The exam's own tabs, in order (#216). */
  tabs: readonly ExamTab[]
}

export const exams: Readonly<Record<ExamKey, Exam>> = {
  'dtz-b1': {
    key: 'dtz-b1',
    name: 'DTZ B1',
    home: '/exams/dtz-b1',
    tabs: [
      { key: 'today', path: '', label: 'today', icon: 'calendar' },
      { key: 'practise', path: 'practise', label: 'practise', icon: 'dumbbell' },
      // Words leads to the exam word list (#145); the review is one tap away from there.
      { key: 'words', path: 'words', label: 'words', icon: 'book' },
      { key: 'results', path: 'results', label: 'results', icon: 'chart' },
    ],
  },
  lid: {
    key: 'lid',
    name: 'Leben in Deutschland',
    home: '/exams/lid',
    tabs: [
      { key: 'overview', path: '', label: 'overview', icon: 'landmark' },
      { key: 'cards', path: 'cards', label: 'cards', icon: 'layers' },
      // A quiz and a test begin on the overview, which has no page of their own for either.
      { key: 'quiz', path: '#quiz', covers: 'quiz', label: 'quiz', icon: 'question' },
      { key: 'test', path: '#test', covers: 'test', label: 'test', icon: 'clipboard' },
    ],
  },
}

export function isExamKey(value: unknown): value is ExamKey {
  return typeof value === 'string' && (examKeys as readonly string[]).includes(value)
}
