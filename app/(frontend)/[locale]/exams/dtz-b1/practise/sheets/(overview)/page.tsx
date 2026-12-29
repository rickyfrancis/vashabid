import type { Metadata } from 'next'

import { requireExam } from '@/features/account-features/require-feature.server'
import { sheetsPageMetadata } from '@/features/exam-area/sheets/page.server'
import { sheetsPage } from '@/features/exam-area/sheets/start-page.server'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): which sheets are open has moved on. */
export const unstable_dynamicStaleTime = 0

type SheetsPageProps = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ again?: string | string[] }> }

export const generateMetadata = ({ params }: SheetsPageProps): Promise<Metadata> => sheetsPageMetadata(params)

/** The start of the answer sheet for tests from outside the site (#256). */
export default async function SheetsPage({ searchParams }: SheetsPageProps) {
  const session = await requireExam('dtz-b1')
  return sheetsPage(session, (await searchParams).again)
}
