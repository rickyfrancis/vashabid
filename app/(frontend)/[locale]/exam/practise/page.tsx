import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const { user } = await requireFeature('exam')
  const [letters, tasks] = await Promise.all([writingServiceFor(user).tasks(), speakingServiceFor(user).tasks()])
  return <PractisePageContent letters={letters} tasks={tasks} />
}
