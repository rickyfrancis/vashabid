import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { sheetView } from '@/features/exam-area/page-lookups.server'
import { sheetsPageMetadata } from '@/features/exam-area/sheets/page.server'
import { SheetScreen } from '@/features/exam-area/sheets/ui/sheet-screen'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): the marks and the state of the sheet have moved on. */
export const unstable_dynamicStaleTime = 0

type SheetPageProps = { params: Promise<{ locale: Locale; sheet: string }> }

export const generateMetadata = ({ params }: SheetPageProps): Promise<Metadata> => sheetsPageMetadata(params)

/** One answer sheet (#256): answered, checked, or finished with its score. */
export default async function SheetPage({ params }: SheetPageProps) {
  const session = await requireExam('dtz-b1')
  const view = await sheetView(session, (await params).sheet)
  if (!view) notFound()
  return <SheetScreen key={view.id} view={view} />
}
