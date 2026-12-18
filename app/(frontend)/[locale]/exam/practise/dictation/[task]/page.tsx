import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { DictationScreen } from '@/features/exam-area/dictation/dictation-screen'
import { dictationPageMetadata } from '@/features/exam-area/dictation/page.server'
import { dictationServiceFor } from '@/features/exam-area/dictation/service'
import type { Locale } from '@/features/i18n/types'

type DictationPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: DictationPageProps): Promise<Metadata> => dictationPageMetadata(params)

/** The sentences of a checked listening task, to write down (#146). */
export default async function DictationPage({ params }: DictationPageProps) {
  const { user } = await requireFeature('exam')
  const { task } = await params
  const view = /^\d+$/.test(task) ? await dictationServiceFor(user).task(Number(task), new Date()) : null
  if (!view) notFound()
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <DictationScreen view={view} />
    </PageContainer>
  )
}
