import { answerSheetCheck } from '@/features/exam-area/sheets/routes.server'

/** Keeps the statements of the check of an answer sheet, or ends it (#256). */
export async function POST(request: Request, { params }: { params: Promise<{ sheet: string }> }): Promise<Response> {
  return answerSheetCheck(request, (await params).sheet)
}
