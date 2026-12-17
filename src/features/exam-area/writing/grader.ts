import type { AiAccount, AiRequest, AiResult, AiService } from '@/lib/ai'
import { gradingSchema, type Verdict } from './grade'
import { gradingInstructions } from './instructions'

export { GRADING_VERSION } from './instructions'

export interface LetterTask {
  points: string[]
  situation: string
}

/** What is asked about a letter, without the account that asks; the calibration asks the same. */
export function gradingRequest(task: LetterTask, text: string) {
  return {
    data: [
      { name: 'situation', text: task.situation },
      { name: 'points', text: task.points.map((point, index) => `${index + 1}. ${point}`).join('\n') },
      { name: 'letter', text },
    ],
    instructions: gradingInstructions,
    purpose: 'grading' as const,
    schema: gradingSchema(text),
  }
}

/** The AI's verdict on a letter, checked against the letter. Can take minutes: never inside a page request. */
export function gradeLetter(
  ai: Pick<AiService, 'structured'>,
  { account, objection, task, text }: { account: AiAccount; objection?: AiRequest['objection']; task: LetterTask; text: string },
): Promise<AiResult<Verdict>> {
  return ai.structured({ account, objection, ...gradingRequest(task, text) })
}
