import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireExam } from '@/features/account-features/require-feature.server'
import { MockResult } from '@/features/exam-area/mock/mock-result'
import { ForgetHoeren, MockScreen } from '@/features/exam-area/mock/mock-screen'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { mockView } from '@/features/exam-area/page-lookups.server'
import { newDesign } from '@/features/design/rollout.server'
import { MockPlayer } from '@/features/exam-area/mock/mock-player'
import { MockResultPlayer } from '@/features/exam-area/mock/mock-result-player'
import { sectionNames } from '@/features/exam-area/mock/names'
import { PayloadExamProfiles } from '@/features/exam-area/profile-repository'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type MockPageProps = { params: Promise<{ locale: Locale; mock: string }> }

export const generateMetadata = ({ params }: MockPageProps): Promise<Metadata> => mockPageMetadata(params)

/** A mock exam (#151): its open section, or its result once the written exam is closed. */
export default async function MockPage({ params }: MockPageProps) {
  const session = await requireExam('dtz-b1')
  const { user } = session
  const view = await mockView(session, (await params).mock)
  if (!view) notFound()
  const isNew = await newDesign('players', user)
  if (view.kind === 'result') {
    if (isNew) {
      return (
        <>
          <ForgetHoeren mock={view.result.id} />
          <MockResultPlayer result={view.result} />
        </>
      )
    }
    return (
      <PageContainer className="py-5 sm:py-8" size="narrow">
        <ForgetHoeren mock={view.result.id} />
        <MockResult result={view.result} />
      </PageContainer>
    )
  }
  const offer = view.section === 'schreiben' ? await writingServiceFor(user).offer() : ({ kind: 'unavailable' } as const)
  const { look } = await new PayloadExamProfiles(user).findSheetSettings()
  if (isNew) {
    return <MockPlayer key={view.section} look={look} offer={offer} view={view} />
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockScreen key={view.section} look={look} offer={offer} view={view} />
    </PageContainer>
  )
}
