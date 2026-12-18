import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { SpeakingPractice } from '@/features/exam-area/speaking/practice/practice-screen'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import type { Locale } from '@/features/i18n/types'

type RecordPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: RecordPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamSpeakingPractice' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A task of Sprechen Teil 1 or 2 answered alone, recorded and written down (#149). */
export default async function RecordPage({ params }: RecordPageProps) {
  const { user } = await requireFeature('exam')
  const { task: id } = await params
  const service = speakingPracticeFor(user)
  const [view, offer] = await Promise.all([/^\d+$/.test(id) ? service.open(Number(id)) : null, service.offer()])
  if (!view) notFound()

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingPractice account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
    </PageContainer>
  )
}
