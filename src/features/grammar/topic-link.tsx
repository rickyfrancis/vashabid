'use client'

import { useTranslations } from 'next-intl'

import { OriginLink } from '@/features/exam-area/origin-link'

/** A link to a grammar topic's page, at its exercises (#147). Its German name is marked German. */
export function GrammarTopicLink({ className, topic }: { className?: string; topic: { name: string; slug: string } }) {
  const t = useTranslations('GrammarTopicLink')
  return (
    <OriginLink
      className={className ?? 'inline-block text-sm font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300'}
      href={`/grammar/${topic.slug}#exercises`}
    >
      {t.rich('label', { name: topic.name, topic: (chunks) => <span lang="de">{chunks}</span> })}
    </OriginLink>
  )
}
