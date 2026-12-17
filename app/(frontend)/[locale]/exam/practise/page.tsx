import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const { user } = await requireFeature('exam')
  const [reading, tasks] = await Promise.all([readingServiceFor(user).items.overview(new Date()), speakingServiceFor(user).tasks()])
  return <PractisePageContent reading={reading} tasks={tasks} />
}
