'use client'

import { BookA, CalendarCheck, ChartNoAxesColumn, Dumbbell, Landmark } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { ExamKey } from '@/features/exams/registry'
import { Link, usePathname } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { examPath } from '@/features/exams/paths'

/** Words leads to the exam word list (#145); the review is one tap away from there. LiD is "Leben in Deutschland" (#152). */
const items = [
  { exam: 'dtz-b1', href: examPath('dtz-b1'), icon: CalendarCheck, name: 'today' },
  { exam: 'dtz-b1', href: examPath('dtz-b1', 'practise'), icon: Dumbbell, name: 'practise' },
  { exam: 'dtz-b1', href: examPath('dtz-b1', 'words'), icon: BookA, name: 'words' },
  { exam: 'lid', href: examPath('lid'), icon: Landmark, name: 'lid' },
  { exam: 'dtz-b1', href: examPath('dtz-b1', 'results'), icon: ChartNoAxesColumn, name: 'results' },
] as const

/**
 * The exam area's own navigation: on a phone at the bottom, where the thumb is (the last place of the shell's column). It
 * leads only to the exams the account may use (#213).
 */
export function ExamNav({ granted }: { granted: readonly ExamKey[] }) {
  const t = useTranslations('ExamArea')
  const pathname = usePathname()
  const isCurrent = (href: string) => pathname === href || (href !== examPath('dtz-b1') && pathname.startsWith(`${href}/`))

  return (
    <nav
      aria-label={t('area')}
      className="sticky bottom-0 z-30 order-last border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:order-none sm:border-b sm:border-t-0"
    >
      <ul className="mx-auto grid max-w-4xl auto-cols-fr grid-flow-col sm:px-8">
        {items.filter(({ exam }) => granted.includes(exam)).map(({ href, icon: Icon, name }) => (
          <li key={href}>
            <Link
              aria-current={isCurrent(href) ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:min-h-12 sm:flex-row sm:gap-2 sm:text-sm',
                isCurrent(href) ? 'text-brand-700 dark:text-brand-300' : 'text-muted',
              )}
              href={href}
            >
              <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
              {name === 'lid' ? (
                // "LiD" on the bar, its whole name for a screen reader, which reads both.
                <span>
                  {t('nav.lid')}
                  <span className="sr-only" lang="de"> Leben in Deutschland</span>
                </span>
              ) : (
                t(`nav.${name}`)
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
