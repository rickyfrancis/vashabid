import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { AppFrame } from '@/components/frame/app-frame'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { DictationScreen } from '@/features/exam-area/dictation/dictation-screen'
import { dictationPageMetadata } from '@/features/exam-area/dictation/page.server'
import { dictationTask } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'

type DictationPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: DictationPageProps): Promise<Metadata> => dictationPageMetadata(params)

/** The sentences of a checked listening task, to write down (#146). */
export default async function DictationPage({ params }: DictationPageProps) {
  const session = await requireFeature('exam')
  const { task } = await params
  const view = await dictationTask(session, task)
  if (!view) notFound()
  if (await newDesign('players', session.user)) {
    const title = examParts[view.part].label
    return (
      <AppFrame title={title}>
        <TaskPlayer area="hoeren" onLeave="/exam/practise/dictation" title={title}>
          <DictationScreen view={view} />
        </TaskPlayer>
      </AppFrame>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <DictationScreen view={view} />
    </PageContainer>
  )
}
