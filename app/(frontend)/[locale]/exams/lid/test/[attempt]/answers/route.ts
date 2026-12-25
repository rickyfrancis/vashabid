import { answerLidTest } from '@/features/exam-area/lid/routes.server'

/** Keeps the answers of a test "Leben in Deutschland", or hands it in (#152). */
export async function POST(request: Request, { params }: { params: Promise<{ attempt: string }> }): Promise<Response> {
  return answerLidTest(request, (await params).attempt)
}
