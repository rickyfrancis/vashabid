'use client'

import { useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { origins } from './origin'
import { useOrigin } from './origin-link'

/** The way back to Today on a page of another exam that the plan opened (#216). */
export function BackToToday() {
  const t = useTranslations('ExamArea')
  const origin = useOrigin()
  if (!origin) return null
  return (
    <Link
      className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-700 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-300"
      href={examPath(origins[origin].exam)}
    >
      {t('backToToday')}
    </Link>
  )
}
