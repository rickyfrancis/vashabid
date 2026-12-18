import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const { user } = await requireFeature('exam')
  const [letters, reading, listening, tasks] = await Promise.all([
    writingServiceFor(user).tasks(),
    readingServiceFor(user).items.overview(new Date()),
    listeningServiceFor(user).items.overview(new Date()),
    speakingServiceFor(user).tasks(),
  ])
  return <PractisePageContent letters={letters} listening={listening} reading={reading} tasks={tasks} />
}
