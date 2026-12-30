import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { newToday } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { sheetServiceFor } from '@/features/exam-area/sheets/service'
import { TodayPageContent } from '@/features/exam-area/today-page-content'
import { sealPlan, todayServiceFor } from '@/features/exam-area/today.server'
import { OnScreen } from '@/features/native-navigation/on-screen'
import { startChoiceOf } from '@/features/exams/start-page'
import type { Locale } from '@/features/i18n/types'

type TodayPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: TodayPageProps): Promise<Metadata> => examPageMetadata(params, 'today')

export default async function ExamTodayPage() {
  const session = await requireExam('dtz-b1')
  if (await newDesign('exam', session.user)) return newToday(session)
  const [today, [sheet]] = await Promise.all([todayServiceFor(session).today(new Date()), sheetServiceFor(session.user).openSheets()])
  return (
    <>
      {/* The plan is stored once it is on screen, not while the page may still be fetched ahead (#221). */}
      <OnScreen plan={sealPlan(session, today.toKeep)} snapshot />
      <TodayPageContent sheet={sheet} startPage={startChoiceOf(session.user)} today={today} />
    </>
  )
}
