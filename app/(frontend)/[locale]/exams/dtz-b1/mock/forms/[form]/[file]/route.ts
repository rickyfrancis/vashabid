import { mockPrintFile } from '@/features/exam-area/mock/routes.server'

/** A file of a form to print (#151): `answer-sheet`, `questions` or `key`. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string; form: string; locale: string }> }): Promise<Response> {
  const { file, form, locale } = await params
  return mockPrintFile(locale, form, file)
}
