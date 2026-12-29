'use client'

import { useTranslations } from 'next-intl'

import type { ExamKey } from '@/features/exams/registry'
import { examTabIcons } from '@/features/exams/tab-icons'
import { examOfAddress, examTabs } from '@/features/exams/tabs'
import { Link, usePathname } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { keptFrom } from './origin'
import { useOrigin } from './origin-link'

/**
 * The exam area's own navigation: on a phone at the bottom, where the thumb is (the last place of the shell's column). Its
 * tabs are those of the exam one is in, as the registry declares them (#216).
 */
export function ExamNav({ granted }: { granted: readonly ExamKey[] }) {
  const t = useTranslations('ExamArea')
  const pathname = usePathname()
  const origin = useOrigin()
  const here = examOfAddress(pathname)
  // A page of the site in the exam's frame (word review from the plan) has the tabs of the first exam.
  const exam = here && granted.includes(here) ? here : granted[0]

  return (
    <nav
      aria-label={t('area')}
      data-exam-nav=""
      className="sticky bottom-0 z-30 order-last border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:order-none sm:border-b sm:border-t-0"
    >
      <ul className="mx-auto grid max-w-4xl auto-cols-fr grid-flow-col sm:px-8">
        {examTabs(exam, granted).map(({ href, icon, isCurrent, label }) => {
          const Icon = examTabIcons[icon]
          const current = isCurrent(pathname)
          return (
            <li key={href}>
              <Link
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 text-center text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:min-h-12 sm:flex-row sm:gap-2 sm:text-sm',
                  current ? 'text-brand-700 dark:text-brand-300' : 'text-muted',
                )}
                href={keptFrom(href, origin)}
              >
                <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
                {t(`nav.${label}`)}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
