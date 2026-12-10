import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { getSession } from '@/features/auth/session.server'
import type { Locale } from '@/features/i18n/types'
import {
  actingUser,
  findPublishedWordId,
  learningEngineFor,
} from '@/features/learning/learner-state.server'
import { VocabularyService } from '@/features/learning/vocabulary-service'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getWordDetail } from '@/features/words/detail'
import { WordDetailPageContent } from '@/features/words/detail-page-content'
import { createWordDetailMetadata } from '@/features/words/metadata'
import { PhraseService } from '@/features/phrases/service'

type WordDetailPageProps = {
  params: Promise<{ locale: Locale; slug: string }>
}

export async function generateMetadata({
  params,
}: WordDetailPageProps): Promise<Metadata> {
  const { locale, slug } = await params
  const { options } = await getLearningSetup()
  const [word, t] = await Promise.all([
    getWordDetail(slug, options.hideVulgarAndOffensiveWords),
    getTranslations({ locale, namespace: 'WordDetail' }),
  ])

  if (!word) return {}

  return createWordDetailMetadata(word, locale, t)
}

export default async function WordDetailPage({ params }: WordDetailPageProps) {
  const { slug } = await params
  const [{ options }, session] = await Promise.all([getLearningSetup(), getSession()])
  const word = await getWordDetail(slug, options.hideVulgarAndOffensiveWords)

  if (!word) notFound()

  const [vocabularyStatus, phrases] = await Promise.all([
    new VocabularyService(
      (actor) => learningEngineFor(actor),
      findPublishedWordId,
    ).statusOf(slug, session ? actingUser(session) : null),
    // Its main phrase and the phrases with it (#26).
    new PhraseService().getWordPhrases(slug),
  ])

  return <WordDetailPageContent phrases={phrases} vocabularyStatus={vocabularyStatus} word={word} />
}
