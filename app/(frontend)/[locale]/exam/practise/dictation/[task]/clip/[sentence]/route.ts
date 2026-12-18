import { dictationClip } from '@/features/exam-area/dictation/routes.server'

/** The clip of a dictation sentence (#146), for its learner with the exam feature only. */
export async function GET(request: Request, { params }: { params: Promise<{ sentence: string; task: string }> }): Promise<Response> {
  const { sentence, task } = await params
  return dictationClip(request, task, sentence)
}
