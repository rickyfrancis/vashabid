import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { TodayPageContent } from '@/features/exam-area/today-page-content'
import { todayServiceFor } from '@/features/exam-area/today.server'
import type { Locale } from '@/features/i18n/types'

type TodayPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: TodayPageProps): Promise<Metadata> => examPageMetadata(params, 'today')

export default async function ExamTodayPage() {
  const session = await requireFeature('exam')
  return <TodayPageContent today={await todayServiceFor(session).today(new Date())} />
}
