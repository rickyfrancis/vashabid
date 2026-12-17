import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-pages/exam-page-frame'
import { examPageMetadata } from '@/features/exam-pages/page.server'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  await requireFeature('exam')
  const t = await getTranslations('ExamPages')
  return <ExamPageFrame title={t('practise.title')}>{t('practise.description')}</ExamPageFrame>
}
