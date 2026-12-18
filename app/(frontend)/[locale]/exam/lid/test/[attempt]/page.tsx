import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { LidTestScreen } from '@/features/exam-area/lid/test-screen'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'

type LidTestPageProps = { params: Promise<{ attempt: string; locale: Locale }> }

export const generateMetadata = ({ params }: LidTestPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** A test "Leben in Deutschland" (#152): to go on with while its time lasts, or with its result. */
export default async function LidTestPage({ params }: LidTestPageProps) {
  const { user } = await requireFeature('exam')
  const { attempt, locale } = await params
  const test = /^\d{1,10}$/.test(attempt) ? await lidServiceFor(user).test(Number(attempt), new Date()) : null
  if (!test) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamLid' })
  return (
    <ExamPageFrame title={t('testHeading')}>
      <LidTestScreen key={`${test.id}-${test.kind}`} test={test} />
    </ExamPageFrame>
  )
}
