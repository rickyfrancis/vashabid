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

/** Sprechen of a mock exam (#151), with a partner or alone, once its written exam is closed. */
export default async function MockSpeakingPage({ params }: MockSpeakingPageProps) {
  const { user } = await requireFeature('exam')
  const { mock } = await params
  const service = mockServiceFor(user)
  const now = new Date()
  const [tasks, alone] = /^\d+$/.test(mock) ? await Promise.all([service.speaking(Number(mock), now), service.speakingAlone(Number(mock), now)]) : [null, null]
  if (!tasks || tasks.length === 0) notFound()
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockSpeaking alone={alone} mock={Number(mock)} tasks={tasks} />
    </PageContainer>
  )
}
