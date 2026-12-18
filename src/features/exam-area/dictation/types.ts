import type { ExamTopic } from '@/features/exam/parts'
import type { ListeningPart } from '../listening/types'
import type { CheckedWord } from './check'

/** A checked listening task whose sentences can be practised as dictation. */
export interface DictationTask {
  id: number
  part: ListeningPart
  /** Of its sentences, how many were right the last time. */
  right: number
  sentences: number
  topic: ExamTopic
}

/** A sentence after checking: the sentence itself only comes then. */
export interface CheckedSentence {
  given: string
  isRight: boolean
  sentence: string
  words: CheckedWord[]
}

/** The page of a task's dictation: each sentence with the length of its clip, and its last check. */
export interface DictationView {
  id: number
  part: ListeningPart
  sentences: { checked: CheckedSentence | null; index: number; seconds: number }[]
  topic: ExamTopic
}
