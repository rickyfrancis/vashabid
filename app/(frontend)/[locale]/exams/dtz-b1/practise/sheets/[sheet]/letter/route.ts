import { answerSheetLetter } from '@/features/exam-area/sheets/routes.server'

/** Reads and keeps the letter of an answer sheet (#260). */
export async function POST(request: Request, { params }: { params: Promise<{ sheet: string }> }): Promise<Response> {
  return answerSheetLetter(request, (await params).sheet)
}
