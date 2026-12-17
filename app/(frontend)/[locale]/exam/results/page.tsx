import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { PayloadExamAttempts } from '@/features/exam-area/attempts-repository'
import { siteDay } from '@/features/exam-area/days'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { ResultsPageContent } from '@/features/exam-area/results/results-page-content'
import type { Locale } from '@/features/i18n/types'

type ResultsPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: ResultsPageProps): Promise<Metadata> => examPageMetadata(params, 'results')

export default async function ExamResultsPage() {
  const { user } = await requireFeature('exam')
  return <ResultsPageContent papers={await new PayloadExamAttempts(user).findPapers()} today={siteDay(new Date())} />
}
