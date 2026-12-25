import type { Metadata } from 'next'

import { hasExam } from '@/features/account-features/features'
import { requireExam } from '@/features/account-features/require-feature.server'
import { LidOverviewContent } from '@/features/exam-area/lid/overview-page-content'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { getDesignPreferences } from '@/features/design/preferences.server'
import { newDesign } from '@/features/design/rollout.server'
import { startChoiceOf } from '@/features/exams/start-page'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'

type LidPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: LidPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** The tab "Leben in Deutschland" of the exam area (#152). */
export default async function LidPage({ params }: LidPageProps) {
  const { user } = await requireExam('lid')
  const { locale } = await params
  const [overview, preferences] = await Promise.all([lidServiceFor(user).overview(new Date()), getDesignPreferences()])
  return (
    <LidOverviewContent
      locale={locale}
      overview={overview}
      sheet={(await newDesign('exam', user)) ? { preferences } : null}
      startPage={startChoiceOf(user)}
      takesDtz={hasExam(user, 'dtz-b1')}
    />
  )
}
