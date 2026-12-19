import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { PayloadExamAttempts } from '@/features/exam-area/attempts-repository'
import { siteDay } from '@/features/exam-area/days'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { newProgress } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { readinessOf } from '@/features/exam-area/readiness/service'
import { ResultsPageContent } from '@/features/exam-area/results/results-page-content'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type ResultsPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: ResultsPageProps): Promise<Metadata> => examPageMetadata(params, 'results')

export default async function ExamResultsPage() {
  const session = await requireFeature('exam')
  const { user } = session
  if (await newDesign('exam', user)) return newProgress(session)
  const now = new Date()
  const [papers, mocks, reading, listening, speaking, letters, readiness] = await Promise.all([
    new PayloadExamAttempts(user).findPapers(),
    mockServiceFor(user).results(now),
    readingServiceFor(user).items.overview(now),
    listeningServiceFor(user).items.overview(now),
    speakingPracticeFor(user).progress(),
    writingServiceFor(user).tasks(),
    readinessOf(user, now),
  ])
  return <ResultsPageContent letters={letters} listening={listening.firstTry} mocks={mocks} papers={papers} readiness={readiness} reading={reading.firstTry} speaking={speaking} today={siteDay(now)} />
}
