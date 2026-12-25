import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireExam } from '@/features/account-features/require-feature.server'
import { DictationScreen } from '@/features/exam-area/dictation/dictation-screen'
import { dictationPageMetadata } from '@/features/exam-area/dictation/page.server'
import { dictationTask } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type DictationPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: DictationPageProps): Promise<Metadata> => dictationPageMetadata(params)

/** The sentences of a checked listening task, to write down (#146). */
export default async function DictationPage({ params }: DictationPageProps) {
  const session = await requireExam('dtz-b1')
  const { task } = await params
  const view = await dictationTask(session, task)
  if (!view) notFound()
  if (await newDesign('players', session.user)) {
    const title = examParts[view.part].label
    return (
      <TaskPlayer area="hoeren" onLeave={examPath('dtz-b1', 'practise', 'dictation')} title={title}>
        <DictationScreen view={view} />
      </TaskPlayer>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <DictationScreen view={view} />
    </PageContainer>
  )
}
