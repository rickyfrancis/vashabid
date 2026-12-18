import { answerWritingRequest } from '@/features/exam-area/writing/answer-request'

/** What the page of a mock exam's Schreiben asks for its letter (#151). */
export async function POST(request: Request, { params }: { params: Promise<{ mock: string }> }): Promise<Response> {
  const { mock } = await params
  return /^[1-9]\d{0,9}$/.test(mock) ? answerWritingRequest(request, Number(mock)) : Response.json({}, { headers: { 'Cache-Control': 'private, no-store' }, status: 400 })
}
