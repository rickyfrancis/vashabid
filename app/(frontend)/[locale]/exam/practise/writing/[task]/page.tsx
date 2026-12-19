import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { AppFrame } from '@/components/frame/app-frame'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { letterTask } from '@/features/exam-area/page-lookups.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { WritingScreen } from '@/features/exam-area/writing/writing-screen'
import type { Locale } from '@/features/i18n/types'

type WritingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: WritingPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamWriting' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A letter task with what the learner has written for it (#140). */
export default async function WritingPage({ params }: WritingPageProps) {
  const session = await requireFeature('exam')
  const { user } = session
  const { task: id } = await params
  const [view, offer] = await Promise.all([letterTask(session, id), writingServiceFor(user).offer()])
  if (!view) notFound()
  if (await newDesign('players', user)) {
    const title = examParts.schreiben.label
    return (
      <AppFrame title={title}>
        <TaskPlayer area="schreiben" onLeave="/exam/practise" title={title}>
          <WritingScreen account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
        </TaskPlayer>
      </AppFrame>
    )
  }

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <WritingScreen account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
    </PageContainer>
  )
}
