'use client'

import { useTranslations } from 'next-intl'

import type { RecordingCredit as RecordingCreditViewModel } from './sentence-recording'

function CreditLink({ children, href }: { children: string; href: null | string }) {
  const t = useTranslations('RecordingCredit')
  if (!href) return <span>{children}</span>
  return (
    <a
      className="rounded-sm font-semibold underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children} <span className="sr-only">({t('opensInNewTab')})</span>
    </a>
  )
}

function Credit({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-muted" data-testid="recording-credit">
      {children}
    </p>
  )
}

/**
 * The credit of a sentence recording (#54, ADR 0006), as small text next to
 * its player: who speaks it, linked to their page, and its license, linked to
 * the Creative Commons deed. Every page that plays a sentence recording shows
 * it; its license requires attribution. Nothing without a credit.
 */
export function RecordingCredit({ credit }: { credit: null | RecordingCreditViewModel }) {
  const t = useTranslations('RecordingCredit')
  if (!credit) return null

  return (
    <Credit>
      {credit.speaker ? (
        <span>
          {t('speaker')}: <CreditLink href={credit.speakerUrl}>{credit.speaker}</CreditLink>
        </span>
      ) : null}
      {credit.license ? (
        <span>
          {t('license')}: <CreditLink href={credit.licenseUrl}>{credit.license}</CreditLink>
        </span>
      ) : null}
    </Credit>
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
    <Credit>
      <span>
        {t('commons')}: <CreditLink href={fileUrl}>Wikimedia Commons</CreditLink>
      </span>
    </Credit>
  )
}
