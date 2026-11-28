'use client'

import { useTranslations } from 'next-intl'

import { useSupportMode } from '@/features/i18n/support-mode-provider'
import { cn } from '@/lib/cn'
import type { WordSupportViewModel } from './types'

export function SupportSnippet({
  className,
  support,
}: {
  className?: string
  /** Grammar and scenario support lines always have English; words may not. */
  support: WordSupportViewModel
}) {
  const t = useTranslations('LearnerSupport')
  const { supportMode } = useSupportMode()
  const showBangla = supportMode !== 'en' && support.bangla !== null
  const showEnglish =
    support.english !== null && (supportMode !== 'bn' || support.bangla === null)

  // An imported word without English terms (das Okay) may have no meaning in
  // any support language yet.
  if (!showEnglish && !showBangla) {
    return (
      <div className={cn('text-sm leading-6 text-muted', className)}>
        <p className="italic">{t('noMeaning')}</p>
      </div>
    )
  }

  return (
    <div className={cn('space-y-2 text-sm leading-6 text-muted', className)}>
      {showEnglish ? (
        <p lang="en">
          {supportMode === 'both' ? (
            <span className="mr-2 font-semibold text-foreground">
              {t('englishLabel')}
            </span>
          ) : null}
          {support.english}
        </p>
      ) : null}
      {showBangla ? (
        <p lang="bn">
          {supportMode === 'both' ? (
            <span className="mr-2 font-semibold text-foreground">
              {t('banglaLabel')}
            </span>
          ) : null}
          {support.bangla}
        </p>
      ) : null}
      {supportMode !== 'en' && support.bangla === null && showEnglish ? (
        <p className="text-xs font-medium text-warning" role="note">
          {t('fallbackNotice')}
        </p>
      ) : null}
    </div>
  )
}
