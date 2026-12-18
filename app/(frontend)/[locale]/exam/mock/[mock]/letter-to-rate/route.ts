import { mockLetterToRate } from '@/features/exam-area/mock/routes.server'

/** The letter of a mock exam for a person to rate, as a file (#151). */
export async function POST(request: Request, { params }: { params: Promise<{ locale: string; mock: string }> }): Promise<Response> {
  const { locale, mock } = await params
  return mockLetterToRate(request, locale, mock)
}
