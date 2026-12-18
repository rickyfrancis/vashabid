import { answerMock } from '@/features/exam-area/mock/routes.server'

/** Keeps the answers of the open section of a mock exam, that a recording began, or ends the section (#151). */
export async function POST(request: Request, { params }: { params: Promise<{ mock: string }> }): Promise<Response> {
  return answerMock(request, (await params).mock)
}
