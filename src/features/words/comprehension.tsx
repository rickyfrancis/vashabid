'use client'

import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui'
import type { SentenceComprehension } from './examples-view-model'
import type { SentenceMark } from './sentence-links-view-model'

/** How each mark looks: a highlight for the new word, a dotted underline for an unknown word (#38). */
export const markStyles: Record<SentenceMark, string> = {
  'new-word': 'rounded-sm bg-accent-100 px-0.5 dark:bg-accent-950',
  unknown: 'underline decoration-dotted decoration-2 decoration-muted underline-offset-[0.25em]',
}

/** The mark in words, for screen readers: the highlight and the underline are only seen. */
export function MarkLabel({ mark }: { mark: SentenceMark }) {
  const t = useTranslations('ComprehensibleInput')
  return <span className="sr-only"> ({t(mark === 'new-word' ? 'newWordLabel' : 'unknownWordLabel')})</span>
}

/** "Comprehensible", or how many words the learner doesn't know yet. */
export function ComprehensionBadge({ comprehension }: { comprehension: SentenceComprehension }) {
  const t = useTranslations('ComprehensibleInput')
  return comprehension.comprehensible ? (
    <Badge data-testid="comprehension" tone="success">
      {t('comprehensible')}
    </Badge>
  ) : (
    <Badge data-testid="comprehension" tone="neutral">
      {t('unknownWords', { count: comprehension.unknownWords })}
    </Badge>
  )
}

/** Says that the list is sorted by what the learner knows, and what the marks mean. */
export function ComprehensibleInputNote() {
  const t = useTranslations('ComprehensibleInput')
  return (
    <p className="mt-3 text-sm text-muted" data-testid="comprehensible-input-note">
      {t('note')}
    </p>
  )
}
