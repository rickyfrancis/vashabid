import type { ExamTopic } from '@/features/exam/parts'
import type { HookImage } from '@/features/memory-hooks/types'
import type { SpeakingPart, SpeakingStage } from './run'

/** A speaking task as two people practise it: everything but the possible answers, which come on request. */
export interface SpeakingTaskView {
  /** What the examiner says, by stage. */
  examiner: Partial<Record<SpeakingStage, string[]>>
  id: number
  part: SpeakingPart
  /** Part 2: the photo to talk about, with its credit. */
  photo: HookImage | null
  /** What stands on the sheet. */
  points: string[]
  situation: null | string
  topic: ExamTopic
}
