import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { MockSpeaking } from '@/features/exam-area/mock/mock-speaking'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import type { Locale } from '@/features/i18n/types'

type MockSpeakingPageProps = { params: Promise<{ locale: Locale; mock: string }> }

export const generateMetadata = ({ params }: MockSpeakingPageProps): Promise<Metadata> => mockPageMetadata(params)

/** Sprechen of a mock exam with a partner (#151), once its written exam is closed. */
export default async function MockSpeakingPage({ params }: MockSpeakingPageProps) {
  const { user } = await requireFeature('exam')
  const { mock } = await params
  const tasks = /^\d+$/.test(mock) ? await mockServiceFor(user).speaking(Number(mock), new Date()) : null
  if (!tasks || tasks.length === 0) notFound()
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockSpeaking mock={Number(mock)} tasks={tasks} />
    </PageContainer>
  )
}
