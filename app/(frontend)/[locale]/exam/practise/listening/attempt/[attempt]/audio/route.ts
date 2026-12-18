import { listeningSound } from '@/features/exam-area/listening/routes.server'

/** The recording of an attempt at a listening task (#146), for its learner with the exam feature only. */
export async function GET(request: Request, { params }: { params: Promise<{ attempt: string }> }): Promise<Response> {
  return listeningSound(request, (await params).attempt)
}
