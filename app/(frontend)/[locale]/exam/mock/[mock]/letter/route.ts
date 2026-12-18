import { answerWritingRequest } from '@/features/exam-area/writing/answer-request'

/** What the page of a mock exam's Schreiben asks for its letter (#151). */
export async function POST(request: Request, { params }: { params: Promise<{ mock: string }> }): Promise<Response> {
  const { mock } = await params
  // A number that is not one is answered with 400, once the session has been asked.
  return answerWritingRequest(request, /^[1-9]\d{0,9}$/.test(mock ?? '') ? Number(mock) : 0)
}
