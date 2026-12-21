import type { ExamPhrase, ExamPhrasePurpose } from './phrases'
import type { ExamTopic } from './parts'

export const studyRegisters = ['formal', 'semi-formal', 'informal'] as const
export type StudyRegister = (typeof studyRegisters)[number]
export const studyCriteria = ['task', 'communication', 'correctness', 'vocabulary'] as const
export type StudyCriterion = (typeof studyCriteria)[number]
export type Trilingual = { bangla: string; english: string; german: string }

export type StudySentence = {
  audio?: string
  bangla: string
  english: string
  german: string
  id: string
  phrases?: { phrase: string; text: string }[]
  variants?: { options: string[]; text: string }[]
}
export type StudySection = { a2: StudySentence[]; point: 1 | 2 | 3 | 4; sentences: StudySentence[]; whyB1: Trilingual }
export type StudyLetter = {
  closing: StudySentence[]
  criteria: Record<StudyCriterion, Trilingual>
  greeting: StudySentence
  key: string
  opening: StudySentence[]
  order: number
  phraseTable: { purpose: ExamPhrasePurpose; sentence: string }[]
  points: [string, string, string, string]
  register: StudyRegister
  sections: StudySection[]
  signature: string
  signOff: StudySentence
  situation: string
  title: string
  topic: ExamTopic
}
export type StudyLetterSummary = Pick<StudyLetter, 'key' | 'order' | 'register' | 'title' | 'topic'>
export type StrategyPage = { body: string; language: 'de' | 'en'; part: string; title: string }
/** What the study letter page gets: the letter and the exam phrases its sentences link to, by key. */
export type StudyLetterView = { letter: StudyLetter; phrases: Record<string, ExamPhrase> }
