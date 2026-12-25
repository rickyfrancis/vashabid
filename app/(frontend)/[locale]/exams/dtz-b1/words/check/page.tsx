import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { QuickCheck } from '@/features/exam-area/words/quick-check'
import { examWordsFor, isTopicKey } from '@/features/exam-area/words/service.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type CheckPageProps = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ from?: string | string[] }> }

export const generateMetadata = ({ params }: CheckPageProps): Promise<Metadata> => examPageMetadata(params, 'words')

/** The quick check (#145), from the start of the exam path or of one topic (`?from=wohnen`). */
export default async function ExamWordsCheckPage({ params, searchParams }: CheckPageProps) {
  const session = await requireExam('dtz-b1')
  const words = examWordsFor(session)
  const [{ locale }, { from: asked }] = await Promise.all([params, searchParams])
  const from = asked === undefined ? 'path' : asked
  if (from !== 'path' && !isTopicKey(from)) notFound()
  const group = await words.group(from, null)
  if (!group) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamArea.words' })
  if (await newDesign('players', session.user)) {
    return (
      <TaskPlayer area="neutral" onLeave={examPath('dtz-b1', 'words')} title={t('checkTitle')} titleLang={locale}>
        <p className="leading-7 text-muted">{t('checkIntro')}</p>
        <QuickCheck from={from} group={group} />
      </TaskPlayer>
    )
  }
  return (
    <ExamPageFrame intro={t('checkIntro')} title={t('checkTitle')}>
      <QuickCheck from={from} group={group} />
    </ExamPageFrame>
  )
}
