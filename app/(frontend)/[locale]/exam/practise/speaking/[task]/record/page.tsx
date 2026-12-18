import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { ConversationScreen } from '@/features/exam-area/speaking/conversation/conversation-screen'
import { conversationFor, isConversationTask } from '@/features/exam-area/speaking/conversation/service'
import { SpeakingPractice } from '@/features/exam-area/speaking/practice/practice-screen'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import type { Locale } from '@/features/i18n/types'

type RecordPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: RecordPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { locale, task } = await params
  const t = await getTranslations({ locale, namespace: (await isConversationTask(task)) ? 'ExamConversation' : 'ExamSpeakingPractice' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A task of Sprechen Teil 1 or 2 answered alone, recorded and written down (#149); Teil 3 with the AI partner (#155). */
export default async function RecordPage({ params }: RecordPageProps) {
  const { user } = await requireFeature('exam')
  const { task: id } = await params
  if (!/^\d+$/.test(id)) notFound()

  if (await isConversationTask(id)) {
    const view = await conversationFor(user).open(Number(id))
    if (!view) notFound()
    return (
      <PageContainer className="py-5 sm:py-10" size="narrow">
        <ConversationScreen account={Number(user.id)} key={view.task.id} view={view} />
      </PageContainer>
    )
  }

  const service = speakingPracticeFor(user)
  const [view, offer] = await Promise.all([service.open(Number(id)), service.offer()])
  if (!view) notFound()
  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingPractice account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
    </PageContainer>
  )
}
