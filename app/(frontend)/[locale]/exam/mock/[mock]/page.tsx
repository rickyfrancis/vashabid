import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { MockResult } from '@/features/exam-area/mock/mock-result'
import { MockScreen } from '@/features/exam-area/mock/mock-screen'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type MockPageProps = { params: Promise<{ locale: Locale; mock: string }> }

export const generateMetadata = ({ params }: MockPageProps): Promise<Metadata> => mockPageMetadata(params)

/** A mock exam (#151): its open section, or its result once the written exam is closed. */
export default async function MockPage({ params }: MockPageProps) {
  const { user } = await requireFeature('exam')
  const { mock } = await params
  const view = /^\d+$/.test(mock) ? await mockServiceFor(user).view(Number(mock), new Date()) : null
  if (!view) notFound()
  if (view.kind === 'result') {
    return (
      <PageContainer className="py-5 sm:py-8" size="narrow">
        <MockResult result={view.result} />
      </PageContainer>
    )
  }
  const offer = view.section === 'schreiben' ? await writingServiceFor(user).offer() : ({ kind: 'unavailable' } as const)
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockScreen key={view.section} offer={offer} view={view} />
    </PageContainer>
  )
}
