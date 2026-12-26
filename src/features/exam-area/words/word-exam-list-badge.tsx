'use client'

import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui'
import { exams } from '@/features/exams/registry'
import { Link } from '@/features/i18n/navigation'
import type { WordExamList } from './word-exam-lists.server'

/** The exams of the account whose word list has this word (#229): per exam a badge that leads to the list. */
export function WordExamListBadge({ lists }: { lists: readonly WordExamList[] }) {
  const t = useTranslations('WordExamList')

  return (
    <ul className="mt-3 flex flex-wrap gap-2" data-testid="word-exam-lists">
      {lists.map(({ exam, href }) => {
        const badge = (
          <Badge className="leading-snug" tone="brand">
            {/* One child, so that the badge's flex box keeps the spaces around the name. */}
            <span>
              {t.rich('onList', { exam: exams[exam].name, german: (name) => <span lang="de">{name}</span> })}
            </span>
          </Badge>
        )
        return (
          <li className="flex" key={exam}>
            {href ? (
              <Link
                className="inline-flex min-h-11 items-center rounded-full underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                href={href}
                // A prefetch of the topic page runs its layout, which loads the whole list.
                prefetch={false}
              >
                {badge}
              </Link>
            ) : (
              badge
            )}
          </li>
        )
      })}
    </ul>
  )
}
