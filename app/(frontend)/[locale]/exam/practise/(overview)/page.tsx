import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const { user } = await requireFeature('exam')
  const [letters, reading, listening, tasks, { open }] = await Promise.all([
    writingServiceFor(user).tasks(),
    readingServiceFor(user).items.overview(new Date()),
    listeningServiceFor(user).items.overview(new Date()),
    speakingServiceFor(user).tasks(),
    mockServiceFor(user).forms(new Date()),
  ])
  return <PractisePageContent letters={letters} listening={listening} mock={open} reading={reading} tasks={tasks} />
}
