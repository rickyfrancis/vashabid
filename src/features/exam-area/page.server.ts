import 'server-only'

import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireExam } from '@/features/account-features/require-feature.server'
import type { Locale } from '@/features/i18n/types'

/** The title of an exam page. Nobody without the exam learns that there is one. */
export async function examPageMetadata(
  params: Promise<{ locale: Locale }>,
  page: 'day' | 'lid' | 'practise' | 'results' | 'today' | 'words',
): Promise<Metadata> {
  await requireExam(page === 'lid' ? 'lid' : 'dtz-b1')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamArea' })
  return { description: t(`${page}.description`), title: `${t(`${page}.title`)} | ${t('area')}` }
}
