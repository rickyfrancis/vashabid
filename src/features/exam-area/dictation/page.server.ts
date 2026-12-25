import 'server-only'

import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireExam } from '@/features/account-features/require-feature.server'
import type { Locale } from '@/features/i18n/types'

/** The title of a dictation page. Nobody without the feature learns that there is one. */
export async function dictationPageMetadata(params: Promise<{ locale: Locale }>): Promise<Metadata> {
  await requireExam('dtz-b1')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamDictation' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}
