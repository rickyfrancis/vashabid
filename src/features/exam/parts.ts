import type { CefrLevel } from '@/lib/content/cefr'

/**
 * The exam (Deutsch-Test für Zuwanderer) in one table: its parts in order,
 * how many tasks a practice exam has of each, and how long the German text
 * of a task may be. The limits are for the checker, which only warns.
 */
export const levelAreas = ['hoeren-lesen', 'schreiben', 'sprechen'] as const
export type LevelArea = (typeof levelAreas)[number]

interface ExamPartRules {
  area: LevelArea
  label: string
  tasksPerForm: number
  /**
   * Words of one text: the whole transcript (each opinion in Hören 4), each
   * text or ad, the model answer in Schreiben. Nothing to measure in Sprechen.
   */
  words?: { max: number; min: number }
}

export const examParts = {
  'hoeren-1': { area: 'hoeren-lesen', label: 'Hören Teil 1', tasksPerForm: 4, words: { max: 90, min: 30 } },
  'hoeren-2': { area: 'hoeren-lesen', label: 'Hören Teil 2', tasksPerForm: 5, words: { max: 90, min: 30 } },
  'hoeren-3': { area: 'hoeren-lesen', label: 'Hören Teil 3', tasksPerForm: 4, words: { max: 170, min: 60 } },
  'hoeren-4': { area: 'hoeren-lesen', label: 'Hören Teil 4', tasksPerForm: 1, words: { max: 90, min: 25 } },
  'lesen-1': { area: 'hoeren-lesen', label: 'Lesen Teil 1', tasksPerForm: 1, words: { max: 220, min: 40 } },
  'lesen-2': { area: 'hoeren-lesen', label: 'Lesen Teil 2', tasksPerForm: 1, words: { max: 70, min: 15 } },
  'lesen-3': { area: 'hoeren-lesen', label: 'Lesen Teil 3', tasksPerForm: 3, words: { max: 180, min: 60 } },
  'lesen-4': { area: 'hoeren-lesen', label: 'Lesen Teil 4', tasksPerForm: 1, words: { max: 350, min: 130 } },
  'lesen-5': { area: 'hoeren-lesen', label: 'Lesen Teil 5', tasksPerForm: 1, words: { max: 180, min: 60 } },
  schreiben: { area: 'schreiben', label: 'Schreiben', tasksPerForm: 2, words: { max: 160, min: 50 } },
  'sprechen-1': { area: 'sprechen', label: 'Sprechen Teil 1', tasksPerForm: 1 },
  'sprechen-2': { area: 'sprechen', label: 'Sprechen Teil 2', tasksPerForm: 2 },
  'sprechen-3': { area: 'sprechen', label: 'Sprechen Teil 3', tasksPerForm: 1 },
} as const satisfies Record<string, ExamPartRules>

export type ExamPart = keyof typeof examParts

/** In exam order. */
export const examPartKeys = Object.keys(examParts) as ExamPart[]

export const partRules = (part: ExamPart): ExamPartRules => examParts[part]

/** The topics the exam takes its tasks from, with their German names. */
export const examTopics = {
  aemter: 'Ämter und Behörden',
  arbeit: 'Arbeit',
  arbeitssuche: 'Arbeitssuche',
  ausbildung: 'Aus- und Weiterbildung',
  banken: 'Banken und Versicherungen',
  einkaufen: 'Einkaufen',
  freizeit: 'Freizeit',
  gesundheit: 'Gesundheit',
  kinder: 'Betreuung und Ausbildung der Kinder',
  medien: 'Mediennutzung',
  mobilitaet: 'Mobilität',
  person: 'Angaben zur Person',
  unterricht: 'Unterricht',
  wohnen: 'Wohnen',
} as const

export type ExamTopic = keyof typeof examTopics
export const examTopicKeys = Object.keys(examTopics) as ExamTopic[]

export const examTaskLevels = ['A2', 'B1'] as const satisfies readonly CefrLevel[]

/** A task is for practice or belongs to one exam form, whose key it then names: `form-1`. */
export const practicePool = 'practice'
export const formKeyPattern = /^form-[1-9]\d*$/

export const voiceAgeGroups = ['child', 'teenager', 'adult', 'senior'] as const
export const voiceGenders = ['female', 'male'] as const
export const itemTypes = ['choice', 'true-false', 'match'] as const
export const scriptStages = ['1A', '1B', '2A', '2B', '3'] as const
export const scriptRoles = ['examiner', 'partner'] as const
