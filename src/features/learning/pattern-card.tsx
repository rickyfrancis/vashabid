'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { grammaticalCaseNames } from '@/features/words/forms'
import { TypedAnswer, TypedFields, type CheckedFormCard } from './form-card'
import { GAP, type AdjectivePatternCardView, type ArticlePatternCardView, type PatternCardView } from './review-view-model'

/** The gap in the German phrase, named for screen readers. */
function Gap() {
  const t = useTranslations('Review')
  const locale = useLocale()
  return (
    <>
      <span aria-hidden="true">{GAP}</span>{' '}
      <span className="sr-only" lang={locale}>
        {t('gap')}
      </span>{' '}
    </>
  )
}

/** What is asked, the phrase with its gap, and the case in words. `id` names the question for its field. */
function Question({ asks, children, id, says }: { asks: string; children: ReactNode; id: string; says: ReactNode }) {
  return (
    <>
      <p className="text-sm font-semibold text-muted">{asks}</p>
      <div id={id}>
        <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground" data-testid="pattern-question" lang="de">
          {children}
        </p>
        <p className="mt-2 text-lg leading-7 text-muted">{says}</p>
      </div>
    </>
  )
}

const german = (chunks: ReactNode) => <span lang="de">{chunks}</span>

/** A noun after a preposition, the article and noun left out (mit ___ (die Frau)), with the kind of article in words. */
function ArticlePrompt({ card: { question }, id }: { card: ArticlePatternCardView; id: string }) {
  const t = useTranslations('Review')
  const asks = question.plural
    ? ({ definite: 'patternDefinitePlural', indefinite: 'patternIndefinitePlural' } as const)
    : ({ definite: 'patternDefinite', indefinite: 'patternIndefinite' } as const)
  return (
    <Question
      asks={t('askPattern')}
      id={id}
      says={t.rich(asks[question.articleKind], { german, grammaticalCase: grammaticalCaseNames[question.grammaticalCase] })}
    >
      {question.preposition} <Gap />
      <span className="text-2xl text-muted">({question.noun})</span>
    </Question>
  )
}

/** A phrase with the adjective left out (#95), its basic form after it: mit einer ___ Frau (gut). */
function AdjectivePrompt({ card: { question }, id }: { card: AdjectivePatternCardView; id: string }) {
  const t = useTranslations('Review')
  const asks = question.plural
    ? ({ mixed: 'adjectiveMixedPlural', strong: 'adjectiveStrongPlural', weak: 'adjectiveWeakPlural' } as const)
    : ({ mixed: 'adjectiveMixed', strong: 'adjectiveStrong', weak: 'adjectiveWeak' } as const)
  return (
    <Question
      asks={t('askAdjective')}
      id={id}
      says={t.rich(asks[question.declension], { german, grammaticalCase: grammaticalCaseNames[question.grammaticalCase] })}
    >
      {question.introduction} {question.article ? `${question.article} ` : null}
      <Gap />
      {question.noun} <span className="text-2xl text-muted">({question.adjective})</span>
    </Question>
  )
}

/** What a pattern card (#94) asks. */
export function PatternCardPrompt({ card, id }: { card: PatternCardView; id: string }) {
  return card.adjective ? <AdjectivePrompt card={card} id={id} /> : <ArticlePrompt card={card} id={id} />
}

const fieldName = (card: PatternCardView) => (card.adjective ? 'adjectiveAnswer' : 'patternAnswer')

/** The one field: article and noun together, or the adjective. */
export function PatternCardField({
  card,
  ...props
}: {
  card: PatternCardView
  describedBy: string
  onCheck: (typed: string[]) => void
  pending: boolean
}) {
  const t = useTranslations('Review')
  return <TypedFields {...props} fields={[{ label: t(fieldName(card)), lettersLabel: t('patternLetters') }]} />
}

/** The checked answer, with the English and word page of its noun, or of its adjective and noun. */
export function PatternCardAnswer({ card, checked }: { card: PatternCardView; checked: CheckedFormCard }) {
  const t = useTranslations('Review')
  const words = card.adjective ? [card.adjective, { headword: card.noun, meanings: card.meanings, slug: card.slug }] : undefined
  return <TypedAnswer card={card} checked={checked} labels={[t(fieldName(card))]} right={t('patternRight')} words={words} />
}
