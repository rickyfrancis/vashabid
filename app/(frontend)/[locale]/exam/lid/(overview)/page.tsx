import type { Metadata } from 'next'

import { requireExam } from '@/features/account-features/require-feature.server'
import { LidOverviewContent } from '@/features/exam-area/lid/overview-page-content'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'

type LidPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: LidPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** The tab "Leben in Deutschland" of the exam area (#152). */
export default async function LidPage({ params }: LidPageProps) {
  const { user } = await requireExam('lid')
  const { locale } = await params
  return <LidOverviewContent locale={locale} overview={await lidServiceFor(user).overview(new Date())} />
}
