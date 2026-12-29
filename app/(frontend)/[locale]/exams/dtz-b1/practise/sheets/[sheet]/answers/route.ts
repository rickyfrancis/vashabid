import { answerSheetMarks } from '@/features/exam-area/sheets/routes.server'

/** Keeps the marks of an answer sheet, or hands it in (#256). */
export async function POST(request: Request, { params }: { params: Promise<{ sheet: string }> }): Promise<Response> {
  return answerSheetMarks(request, (await params).sheet)
}
