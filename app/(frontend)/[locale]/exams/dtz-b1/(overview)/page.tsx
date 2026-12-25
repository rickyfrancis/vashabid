import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { newToday } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { TodayPageContent } from '@/features/exam-area/today-page-content'
import { todayServiceFor } from '@/features/exam-area/today.server'
import { startChoiceOf } from '@/features/exams/start-page'
import type { Locale } from '@/features/i18n/types'

type TodayPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: TodayPageProps): Promise<Metadata> => examPageMetadata(params, 'today')

export default async function ExamTodayPage() {
  const session = await requireExam('dtz-b1')
  if (await newDesign('exam', session.user)) return newToday(session)
  return <TodayPageContent startPage={startChoiceOf(session.user)} today={await todayServiceFor(session).today(new Date())} />
}
