import { answerListening } from '@/features/exam-area/listening/routes.server'

/** Keeps the answers of an attempt at a listening task, that its recording began, or hands it in (#146). */
export async function POST(request: Request, { params }: { params: Promise<{ attempt: string }> }): Promise<Response> {
  return answerListening(request, (await params).attempt)
}
