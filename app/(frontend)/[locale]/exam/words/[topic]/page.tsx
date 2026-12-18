import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { examWordsFor, isTopicKey } from '@/features/exam-area/words/service.server'
import { TopicPageContent } from '@/features/exam-area/words/topic-page-content'
import type { Locale } from '@/features/i18n/types'

type TopicPageProps = { params: Promise<{ locale: Locale; topic: string }> }

export const generateMetadata = ({ params }: TopicPageProps): Promise<Metadata> => examPageMetadata(params, 'words')

export default async function ExamWordsTopicPage({ params }: TopicPageProps) {
  const words = examWordsFor(await requireFeature('exam'))
  const { topic } = await params
  if (!isTopicKey(topic)) notFound()
  const listed = await words.topic(topic)
  // With no list imported, the Words page says so.
  if (!listed) notFound()
  return <TopicPageContent topic={topic} words={listed} />
}
