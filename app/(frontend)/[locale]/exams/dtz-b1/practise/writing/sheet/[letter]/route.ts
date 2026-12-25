import { answerSheet } from '@/features/exam-area/writing/person/sheet-route'

/** A handed-in letter with an empty rating sheet, to print for a person (#157). */
export async function GET(request: Request, { params }: { params: Promise<{ letter: string; locale: string }> }) {
  return answerSheet(request, await params)
}
