import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { ListeningScreen } from '@/features/exam-area/listening/listening-screen'
import { listeningPageMetadata } from '@/features/exam-area/listening/page.server'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import type { Locale } from '@/features/i18n/types'

type ListeningAttemptPageProps = { params: Promise<{ attempt: string; locale: Locale }> }

export const generateMetadata = ({ params }: ListeningAttemptPageProps): Promise<Metadata> => listeningPageMetadata(params)

/** An attempt at a listening task (#146): to go on with, or with its result and transcript. */
export default async function ListeningAttemptPage({ params }: ListeningAttemptPageProps) {
  const { user } = await requireFeature('exam')
  const { attempt: id } = await params
  const found = /^\d+$/.test(id) ? await listeningServiceFor(user).result(Number(id), new Date()) : null
  if (!found) notFound()
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <ListeningScreen key={found.attempt.id} {...found} />
    </PageContainer>
  )
}
