import 'server-only'

import type { Payload } from 'payload'

import { practicePool, scriptStages } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
import type { ActingLearner } from '@/features/learning/repository'
import { PayloadExamAttempts } from '../attempts-repository'
import { siteDay } from '../days'
import { inPractiseOrder, type PractisedSpeakingTask } from './order'
import { SpeakingTaskRepository } from './repository'
import { isSpeakingPart, type SpeakingPart, type SpeakingStage } from './run'
import type { SpeakingTaskView } from './types'

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31

/** Speaking practice for two (#136). Ids and stages come from the browser, so each method checks them. */
export class SpeakingService {
  constructor(
    private readonly exam: ExamService,
    private readonly speakingTasks: SpeakingTaskRepository,
    private readonly attempts: PayloadExamAttempts,
  ) {}

  /** Every task for practice, those not done yet first. */
  async tasks(): Promise<PractisedSpeakingTask[]> {
    const [tasks, done] = await Promise.all([this.speakingTasks.findAll(), this.attempts.findSpeaking()])
    return inPractiseOrder(tasks, done)
  }

  /** A task to practise, without the possible answers; null when there is none for practice. */
  async open(id: unknown): Promise<null | SpeakingTaskView> {
    const found = await this.find(id)
    return found && toSpeakingView(found, found.part === 'sprechen-2' ? await this.speakingTasks.findPhoto(found.task.id) : null)
  }

  /** What one could say in a stage. Only for somebody who asked for it. */
  async possibleAnswers(id: unknown, stage: unknown): Promise<null | string[]> {
    if (!scriptStages.includes(stage as SpeakingStage)) return null
    const found = await this.find(id)
    return found ? found.script.filter((line) => line.role === 'partner' && line.stage === stage).map(({ text }) => text) : null
  }

  /** Keeps that the learner did this task today. Nothing of what was said is kept. */
  async finish(id: unknown, now: Date): Promise<boolean> {
    const found = await this.find(id)
    if (!found) return false
    await this.attempts.saveSpeaking(found.task.id, siteDay(now))
    return true
  }

  private async find(id: unknown): Promise<(ExamTaskWithAnswers & { part: SpeakingPart }) | null> {
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id) : null
    if (!found || found.task.pool !== practicePool || !isSpeakingPart(found.task.part)) return null
    return { ...found, part: found.task.part }
  }
}

/** A speaking task as two people do it: the examiner's lines by stage, the sheet, and the photo of part 2. */
export function toSpeakingView({ script, task }: ExamTaskWithAnswers, photo: SpeakingTaskView['photo']): SpeakingTaskView | null {
  if (!isSpeakingPart(task.part)) return null
  const examiner: SpeakingTaskView['examiner'] = {}
  for (const { role, stage, text } of script) if (role === 'examiner') (examiner[stage] ??= []).push(text)
  return { examiner, id: task.id, part: task.part, photo, points: task.points, situation: task.situation, topic: task.topic }
}

export const speakingServiceFor = (learner: ActingLearner, payload?: () => Promise<Payload>): SpeakingService =>
  new SpeakingService(new ExamService(payload), new SpeakingTaskRepository(payload), new PayloadExamAttempts(learner, payload))
