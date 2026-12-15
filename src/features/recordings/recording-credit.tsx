'use client'

import { useTranslations } from 'next-intl'

import { CreditLine, CreditLink } from '@/features/credits/credit-line'
import type { RecordingCredit as RecordingCreditViewModel } from './sentence-recording'

/**
 * The credit of a sentence recording (#54, ADR 0006), as small text next to
 * its player: who speaks it, linked to their page, and its license, linked to
 * the Creative Commons deed. Every page that plays a sentence recording shows
 * it; its license requires attribution. Nothing without a credit.
 */
export function RecordingCredit({ credit }: { credit: null | RecordingCreditViewModel }) {
  const t = useTranslations('RecordingCredit')
  const tCredits = useTranslations('Credits')
  if (!credit) return null

  return (
    <CreditLine testId="recording-credit">
      {credit.speaker ? (
        <span>
          {t('speaker')}: <CreditLink href={credit.speakerUrl}>{credit.speaker}</CreditLink>
        </span>
      ) : null}
      {credit.license ? (
        <span>
          {tCredits('license')}: <CreditLink href={credit.licenseUrl}>{credit.license}</CreditLink>
        </span>
      ) : null}
    </CreditLine>
  )
}

/**
 * The credit of a word's pronunciation recording: its Wikimedia Commons file
 * page, which holds its author and license. Nothing without one.
 */
export function CommonsCredit({ fileUrl }: { fileUrl: null | string }) {
  const t = useTranslations('RecordingCredit')
  if (!fileUrl) return null

  return (
    <CreditLine testId="recording-credit">
      <span>
        {t('commons')}: <CreditLink href={fileUrl}>Wikimedia Commons</CreditLink>
      </span>
    </CreditLine>
  )
}
