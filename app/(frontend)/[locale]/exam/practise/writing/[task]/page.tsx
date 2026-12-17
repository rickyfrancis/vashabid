import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { WritingScreen } from '@/features/exam-area/writing/writing-screen'
import type { Locale } from '@/features/i18n/types'

type WritingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: WritingPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamWriting' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A letter task with what the learner has written for it (#140). */
export default async function WritingPage({ params }: WritingPageProps) {
  const { user } = await requireFeature('exam')
  const { task: id } = await params
  const service = writingServiceFor(user)
  const [view, offer] = await Promise.all([/^\d+$/.test(id) ? service.open(Number(id)) : null, service.offer()])
  if (!view) notFound()

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <WritingScreen account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
    </PageContainer>
  )
}
