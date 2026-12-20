import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { wordsOfTopic } from '@/features/exam-area/page-lookups.server'
import { isTopicKey } from '@/features/exam-area/words/service.server'
import { TopicPageContent } from '@/features/exam-area/words/topic-page-content'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type TopicPageProps = { params: Promise<{ locale: Locale; topic: string }> }

export const generateMetadata = ({ params }: TopicPageProps): Promise<Metadata> => examPageMetadata(params, 'words')

export default async function ExamWordsTopicPage({ params }: TopicPageProps) {
  const session = await requireFeature('exam')
  const { topic } = await params
  // With no list imported, the Words page says so.
  const listed = await wordsOfTopic(session, topic)
  if (!listed || !isTopicKey(topic)) notFound()
  return <TopicPageContent topic={topic} words={listed} />
}
