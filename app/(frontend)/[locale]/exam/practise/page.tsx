import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-pages/page.server'
import { PractisePageContent } from '@/features/exam-pages/practise-page-content'
import { speakingServiceFor } from '@/features/exam-pages/speaking/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const { user } = await requireFeature('exam')
  return <PractisePageContent tasks={await speakingServiceFor(user).tasks()} />
}
