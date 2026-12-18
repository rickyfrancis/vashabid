import { checkDictationSentence } from '@/features/exam-area/dictation/routes.server'

/** Checks what the learner wrote for a sentence of a dictation, and keeps it (#146). */
export async function POST(request: Request, { params }: { params: Promise<{ task: string }> }): Promise<Response> {
  return checkDictationSentence(request, (await params).task)
}
