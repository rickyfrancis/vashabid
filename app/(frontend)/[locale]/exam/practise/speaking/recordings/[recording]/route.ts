import { answerRecordingSound } from '@/features/exam-area/speaking/practice/routes'

/** The sound of a recording, for the learner who made it (#149). */
export async function GET(request: Request, { params }: { params: Promise<{ recording: string }> }) {
  return answerRecordingSound(request, (await params).recording)
}
