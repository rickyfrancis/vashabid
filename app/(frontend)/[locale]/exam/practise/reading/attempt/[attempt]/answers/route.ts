import { answerReading } from '@/features/exam-area/reading/answer-reading.server'

/** Keeps the answers of an attempt at a reading task, or hands it in (#139). */
export async function POST(request: Request, { params }: { params: Promise<{ attempt: string }> }): Promise<Response> {
  return answerReading(request, (await params).attempt)
}
