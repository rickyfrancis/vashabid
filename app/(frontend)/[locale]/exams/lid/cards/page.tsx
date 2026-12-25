import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { LidPractice } from '@/features/exam-area/lid/practice-screen'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { keptFrom } from '@/features/exam-area/origin'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type LidCardsPageProps = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ from?: string | string[] }> }

export const generateMetadata = ({ params }: LidCardsPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** Today's question cards "Leben in Deutschland" (#152): the new ones and those that are due. */
export default async function LidCardsPage({ params, searchParams }: LidCardsPageProps) {
  const { user } = await requireExam('lid')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamLid' })
  const { cards } = await lidServiceFor(user).cards(new Date())
  if (await newDesign('players', user)) {
    return (
      <TaskPlayer area="lid" onLeave={keptFrom(examPath('lid'), (await searchParams).from)} title={t('cardsLink')} titleLang={locale}>
        <LidPractice cards={cards} kind="cards" />
      </TaskPlayer>
    )
  }
  return (
    <ExamPageFrame title={t('cardsLink')}>
      <LidPractice cards={cards} kind="cards" />
    </ExamPageFrame>
  )
}
