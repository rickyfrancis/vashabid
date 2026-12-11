import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { getGrammarDetail } from '@/features/grammar/detail'
import { GrammarDetailPageContent } from '@/features/grammar/detail-page-content'
import { createGrammarDetailMetadata } from '@/features/grammar/metadata'
import type { Locale } from '@/features/i18n/types'
import { getSession } from '@/features/auth/session.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { MistakeService } from '@/features/mistakes/service'

type GrammarDetailPageProps = {
  params: Promise<{ locale: Locale; slug: string }>
}

export async function generateMetadata({
  params,
}: GrammarDetailPageProps): Promise<Metadata> {
  const { locale, slug } = await params
  const { options } = await getLearningSetup()
  const [topic, t] = await Promise.all([
    getGrammarDetail(slug, options.hideVulgarAndOffensiveWords),
    getTranslations({ locale, namespace: 'GrammarDetail' }),
  ])

  if (!topic) return {}

  return createGrammarDetailMetadata(topic, locale, t)
}

export default async function GrammarDetailPage({
  params,
}: GrammarDetailPageProps) {
  const { slug } = await params
  const [{ options }, session] = await Promise.all([getLearningSetup(), getSession()])
  const [topic, traps] = await Promise.all([
    getGrammarDetail(slug, options.hideVulgarAndOffensiveWords),
    // Its common mistakes and real learner errors (#33).
    new MistakeService().getTopicTraps(slug),
  ])

  if (!topic) notFound()

  // A signed-in learner's exercise results are kept; a visitor's are not.
  return <GrammarDetailPageContent keepsResults={session !== null} topic={topic} traps={traps} />
}
