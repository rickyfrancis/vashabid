import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { PayloadExamAttempts } from '@/features/exam-area/attempts-repository'
import { siteDay } from '@/features/exam-area/days'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { overdueAsShown } from '@/features/exam-area/overdue'
import { newProgress } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { readinessOf } from '@/features/exam-area/readiness/service'
import { ResultsPageContent } from '@/features/exam-area/results/results-page-content'
import { sheetServiceFor } from '@/features/exam-area/sheets/service'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { OnScreen } from '@/features/native-navigation/on-screen'
import type { Locale } from '@/features/i18n/types'
import { getPayloadClient } from '@/lib/payload/getPayload'

type ResultsPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: ResultsPageProps): Promise<Metadata> => examPageMetadata(params, 'results')

export default async function ExamResultsPage() {
  const session = await requireExam('dtz-b1')
  const { user } = session
  if (await newDesign('exam', user)) {
    return (
      <>
        <OnScreen />
        {await newProgress(session)}
      </>
    )
  }
  const now = new Date()
  // What is overdue is shown as handed in and stored once the page is on screen (#221).
  const rehearsal = await overdueAsShown(user)
  const [papers, mocks, reading, listening, speaking, letters, readiness, sheets] = await Promise.all([
    new PayloadExamAttempts(user).findPapers(),
    mockServiceFor(user, { rehearsal }).results(now),
    readingServiceFor(user, getPayloadClient, rehearsal).items.overview(now),
    listeningServiceFor(user, getPayloadClient, undefined, rehearsal).items.overview(now),
    speakingPracticeFor(user).progress(),
    writingServiceFor(user, { rehearsal }).tasks(),
    readinessOf(user, now, rehearsal),
    sheetServiceFor(user).results(),
  ])
  return (
    <>
      <OnScreen />
      <ResultsPageContent letters={letters} listening={listening.firstTry} mocks={mocks} papers={papers} readiness={readiness} reading={reading.firstTry} sheets={{ results: sheets, tasks: [...listening.tasks, ...reading.tasks] }} speaking={speaking} today={siteDay(now)} />
    </>
  )
}
