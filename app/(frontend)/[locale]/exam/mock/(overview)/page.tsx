import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { MockList } from '@/features/exam-area/mock/mock-list'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type MockListPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: MockListPageProps): Promise<Metadata> => mockPageMetadata(params)

/** The practice exams to take as on the day, and the mock exam that is open (#151). */
export default async function MockListPage() {
  const { user } = await requireFeature('exam')
  const { forms, open, openForm } = await mockServiceFor(user).forms(new Date())
  return <MockList forms={forms} open={open} openForm={openForm} />
}
