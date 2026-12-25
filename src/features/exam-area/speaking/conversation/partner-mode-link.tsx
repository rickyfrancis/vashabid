'use client'

import { useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'

/** A link to practising the task with another person at one device: partner mode (#136). */
export function PartnerModeLink({ task }: { task: number }) {
  const t = useTranslations('ExamConversation')
  return <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={examPath('dtz-b1', 'practise', 'speaking', task)}>{t('withPartner')}</Link>
}
