import 'server-only'

import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireExam } from '@/features/account-features/require-feature.server'
import type { Locale } from '@/features/i18n/types'

/** The title of the pages of the answer sheet. Nobody without the exam learns that there is one. */
export async function sheetsPageMetadata(params: Promise<{ locale: Locale }>): Promise<Metadata> {
  await requireExam('dtz-b1')
  const { locale } = await params
  const [t, area] = await Promise.all([getTranslations({ locale, namespace: 'ExamSheets' }), getTranslations({ locale, namespace: 'ExamArea' })])
  return { description: t('description'), title: `${t('title')} | ${area('area')}` }
}
