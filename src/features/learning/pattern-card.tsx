'use client'

import { useLocale, useTranslations } from 'next-intl'

import { grammaticalCaseNames } from '@/features/words/forms'
import { TypedAnswer, TypedFields, type CheckedFormCard } from './form-card'
import { GAP, type PatternCardView } from './review-view-model'

/**
 * What a pattern card (#94) asks: a noun after a preposition, the article and
 * noun left out (mit ___ (die Frau)), with the case and the kind of article in
 * words. `id` names the question for its field.
 */
export function PatternCardPrompt({ card: { question }, id }: { card: PatternCardView; id: string }) {
  const t = useTranslations('Review')
  const locale = useLocale()
  const asks = question.plural
    ? ({ definite: 'patternDefinitePlural', indefinite: 'patternIndefinitePlural' } as const)
    : ({ definite: 'patternDefinite', indefinite: 'patternIndefinite' } as const)
  return (
    <>
      <p className="text-sm font-semibold text-muted">{t('askPattern')}</p>
      <div id={id}>
        <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground" data-testid="pattern-question" lang="de">
          {question.preposition} <span aria-hidden="true">{GAP}</span>{' '}
          <span className="sr-only" lang={locale}>
            {t('gap')}
          </span>{' '}
          <span className="text-2xl text-muted">({question.noun})</span>
        </p>
        <p className="mt-2 text-lg leading-7 text-muted">
          {t.rich(asks[question.articleKind], {
            german: (chunks) => <span lang="de">{chunks}</span>,
            grammaticalCase: grammaticalCaseNames[question.grammaticalCase],
          })}
        </p>
      </div>
    </>
  )
}

/** The one field: article and noun together. */
export function PatternCardField(props: { describedBy: string; onCheck: (typed: string[]) => void; pending: boolean }) {
  const t = useTranslations('Review')
  return <TypedFields {...props} fields={[{ label: t('patternAnswer'), lettersLabel: t('patternLetters') }]} />
}

/** The checked article and noun, with the noun's English and word page. */
export function PatternCardAnswer({ card, checked }: { card: PatternCardView; checked: CheckedFormCard }) {
  const t = useTranslations('Review')
  return <TypedAnswer card={card} checked={checked} labels={[t('patternAnswer')]} right={t('patternRight')} />
}
