import type { LetterTask } from '../../writing/grader'
import { studyCheckInstructions } from './instructions'
import { studySchema } from './verdict'

/** What is asked about a letter, without the account that asks. The study letter is no part of it. */
export function studyCheckRequest(task: LetterTask, text: string) {
  return {
    data: [
      { name: 'situation', text: task.situation },
      { name: 'points', text: task.points.map((point, index) => `${index + 1}. ${point}`).join('\n') },
      { name: 'letter', text },
    ],
    instructions: studyCheckInstructions,
    purpose: 'grading' as const,
    schema: studySchema(text),
  }
}
