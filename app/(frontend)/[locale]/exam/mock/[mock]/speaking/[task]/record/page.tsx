import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { SpeakingPractice } from '@/features/exam-area/speaking/practice/practice-screen'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import type { Locale } from '@/features/i18n/types'

type MockRecordPageProps = { params: Promise<{ locale: Locale; mock: string; task: string }> }

export const generateMetadata = ({ params }: MockRecordPageProps): Promise<Metadata> => mockPageMetadata(params)

/** Part 1 or 2 of a mock exam's Sprechen done alone, with recordings (#151), once its written exam is closed. */
export default async function MockRecordPage({ params }: MockRecordPageProps) {
  const { user } = await requireFeature('exam')
  const { mock, task } = await params
  if (!/^\d+$/.test(mock) || !/^\d+$/.test(task)) notFound()
  const service = speakingPracticeFor(user)
  const [view, offer] = await Promise.all([service.open(Number(task), { mock: Number(mock) }), service.offer()])
  if (!view) notFound()

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingPractice account={Number(user.id)} key={view.task.id} mock={Number(mock)} offer={offer} view={view} />
    </PageContainer>
  )
}
