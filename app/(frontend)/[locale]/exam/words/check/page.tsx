import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { AppFrame } from '@/components/frame/app-frame'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { QuickCheck } from '@/features/exam-area/words/quick-check'
import { examWordsFor, isTopicKey } from '@/features/exam-area/words/service.server'
import type { Locale } from '@/features/i18n/types'

type CheckPageProps = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ from?: string | string[] }> }

export const generateMetadata = ({ params }: CheckPageProps): Promise<Metadata> => examPageMetadata(params, 'words')

/** The quick check (#145), from the start of the exam path or of one topic (`?from=wohnen`). */
export default async function ExamWordsCheckPage({ params, searchParams }: CheckPageProps) {
  const session = await requireFeature('exam')
  const words = examWordsFor(session)
  const [{ locale }, { from: asked }] = await Promise.all([params, searchParams])
  const from = asked === undefined ? 'path' : asked
  if (from !== 'path' && !isTopicKey(from)) notFound()
  const group = await words.group(from, null)
  if (!group) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamArea.words' })
  if (await newDesign('players', session.user)) {
    return (
      <AppFrame title={t('checkTitle')}>
        <TaskPlayer area="neutral" onLeave="/exam/words" title={t('checkTitle')} titleLang={locale}>
          <p className="leading-7 text-muted">{t('checkIntro')}</p>
          <QuickCheck from={from} group={group} />
        </TaskPlayer>
      </AppFrame>
    )
  }
  return (
    <ExamPageFrame intro={t('checkIntro')} title={t('checkTitle')}>
      <QuickCheck from={from} group={group} />
    </ExamPageFrame>
  )
}
