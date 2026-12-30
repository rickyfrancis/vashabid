import { sql } from '@payloadcms/db-postgres/drizzle'

import { examParts } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { AiAccount, AiRequest, AiResult, AiService } from '@/lib/ai'
import { databaseOf } from '@/lib/ai/spending'
import type { Heard } from '@/lib/speech'
import type { GradingDesk } from '../../writing/runner'
import { gradeConversation } from '../conversation/grading'
import { partnerTaskOf } from '../conversation/partner'
import { gradingSchema, type SpeakingVerdict } from './grade'
import { SPEAKING_GRADING_VERSION, speakingGradingInstructions } from './instructions'
import { measure, type SpeakingMeasures } from './measures'
import { isRecordedPart, stepsOf, type RecordedPart, type Step } from './steps'

export interface SpokenTask {
  part: RecordedPart
  /** Part 2: what the photo shows. */
  photo: null | string
  /** Part 1: the words on the sheet. */
  points: string[]
  title: string
}

/** The confirmed transcripts as one text, one answer a line: the quotes of a grade must be passages of it. */
export const transcriptOf = (answers: readonly string[]) => answers.join('\n')

/** What is asked about a spoken answer, without the account that asks. Only confirmed text is sent: never a recording. */
export function speakingGradingRequest(task: SpokenTask, steps: readonly Pick<Step, 'question' | 'stage'>[], answers: readonly string[], measures: SpeakingMeasures) {
  const sheet = task.part === 'sprechen-1' ? [{ name: 'sheet', text: task.points.join(', ') }] : [{ name: 'photo', text: task.photo ?? '' }]
  return {
    data: [
      { name: 'part', text: examParts[task.part].label },
      { name: 'task', text: task.title },
      ...sheet.filter(({ text }) => text.trim() !== ''),
      ...steps.flatMap(({ question, stage }, index) => [
        { name: `question ${index + 1} (${stage})`, text: question },
        { name: `answer ${index + 1} (${stage})`, text: answers[index]?.trim() || '(nothing said)' },
      ]),
      {
        name: 'measures',
        text: `words per minute: ${measures.wordsPerMinute ?? 'unknown'}; pauses of 2 seconds or longer: ${measures.longPauses}`,
      },
    ],
    instructions: speakingGradingInstructions,
    purpose: 'grading' as const,
    schema: gradingSchema(task.part, transcriptOf(answers)),
  }
}

/** The AI's verdict on a spoken answer, checked against its transcript. Can take minutes: never inside a page request. */
export function gradeSpokenAnswer(
  ai: Pick<AiService, 'structured'>,
  { account, answers, measures, objection, steps, task }: { account: AiAccount; answers: string[]; measures: SpeakingMeasures; objection?: AiRequest['objection']; steps: Step[]; task: SpokenTask },
): Promise<AiResult<SpeakingVerdict>> {
  return ai.structured({ account, objection, ...speakingGradingRequest(task, steps, answers, measures) })
}

/** Spoken answers (#149) and conversations with the AI partner (#155), graded by the same runner as letters. */
export const speakingDesk: GradingDesk = {
  name: 'Spoken answers',
  table: 'exam_speaking_answers',
  version: SPEAKING_GRADING_VERSION,
  async verdict({ id, task: taskId }, { ai, objection, payload }) {
    if (taskId === null) return { kind: 'failed' }
    const found = await new ExamService(payload).getTaskWithAnswers(taskId, { retired: true })
    if (found?.task.part === 'sprechen-3') {
      // A conversation with the AI partner (#155): the turns that were said, both sides', in order.
      const { rows } = await databaseOf(await payload()).execute(
        sql`SELECT "speaker", "text" FROM "exam_conversation_turns" WHERE "answer_id" = ${id} AND "state" = 'done' ORDER BY "index"`,
      )
      const turns = (rows as { speaker: 'learner' | 'partner'; text: null | string }[]).map(({ speaker, text }) => ({ speaker, text: text ?? '' }))
      return gradeConversation(ai, { account: { id: 0 }, objection, task: partnerTaskOf(found), turns })
    }
    if (!found || !isRecordedPart(found.task.part)) return { kind: 'failed' }
    const { rows } = await databaseOf(await payload()).execute(
      sql`SELECT "index", "text", "heard" FROM "exam_recordings" WHERE "answer_id" = ${id} AND "kind" = 'step' AND "confirmed_at" IS NOT NULL ORDER BY "index"`,
    )
    const steps = stepsOf(found.script)
    const recordings = rows as { heard: Heard | null; index: number | string; text: null | string }[]
    if (recordings.length !== steps.length) return { kind: 'failed' }
    const task = { part: found.task.part, photo: found.task.photo?.alt ?? null, points: found.task.points, title: found.title }
    return gradeSpokenAnswer(ai, {
      account: { id: 0 },
      answers: recordings.map(({ text }) => text ?? ''),
      measures: measure(recordings.map(({ heard }) => heard?.words ?? [])),
      objection,
      steps,
      task,
    })
  },
}
