'use client'

import { useTranslations } from 'next-intl'

import { CreditLine, CreditLink, LicenseText } from './credit-line'
import type {
  ExerciseCredit as ExerciseCreditViewModel,
  ExplanationCredit as ExplanationCreditViewModel,
} from './view-model'

function License({ license }: { license: null | string }) {
  const t = useTranslations('Credits')
  if (!license) return null
  return (
    <span>
      {t('license')}: <LicenseText text={license} />
    </span>
  )
}

/**
 * The credit of a grammar explanation, under its text: the title of the page
 * it was adapted from, linked to it, and its license (#97, ADR 0007). Nothing
 * for an explanation of our own.
 */
export function ExplanationCredit({ credit }: { credit: ExplanationCreditViewModel | null }) {
  const t = useTranslations('Credits')
  if (!credit) return null

  return (
    <CreditLine testId="explanation-credit">
      {credit.title || credit.url ? (
        <span>
          {t('adaptedFrom')}: <CreditLink href={credit.url}>{credit.title ?? t('sourcePage')}</CreditLink>
        </span>
      ) : null}
      <License license={credit.license} />
    </CreditLine>
  )
}

/**
 * The credit of a grammar exercise, one small line in the exercise player:
 * its author, its page and its license (#97, ADR 0007). A page that shows the
 * answer is linked only once the learner has answered. Nothing for an
 * exercise of our own.
 */
export function ExerciseCredit({ answered, credit }: { answered: boolean; credit: ExerciseCreditViewModel | null }) {
  const t = useTranslations('Credits')
  if (!credit) return null

  return (
    <CreditLine testId="exercise-credit">
      {credit.author ? (
        <span>
          {t('author')}: {credit.author}
        </span>
      ) : null}
      {credit.url && (answered || !credit.urlShowsAnswer) ? (
        <CreditLink href={credit.url}>{t('sourcePage')}</CreditLink>
      ) : null}
      <License license={credit.license} />
    </CreditLine>
  )
}
