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
  /** Where the idea for the topic came from (#282), where it is named. */
  topicIdea?: string
}
export type StudyLetterSummary = Pick<StudyLetter, 'key' | 'order' | 'register' | 'title' | 'topic' | 'topicIdea'>
export type StrategyPage = { body: string; language: 'de' | 'en'; part: string; title: string }
/** A page of a part beside its main page (#282), at its place among them. */
export type FurtherStrategyPage = StrategyPage & { order: number; page: string }
/** What the study letter page gets: the letter and the exam phrases its sentences link to, by key. */
export type StudyLetterView = { letter: StudyLetter; phrases: Record<string, ExamPhrase> }
