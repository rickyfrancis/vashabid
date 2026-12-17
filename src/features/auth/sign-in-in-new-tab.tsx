'use client'

import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'

/** Sign in, in a new tab, so what is on the page stays to be saved again. */
export function SignInInNewTab() {
  const t = useTranslations('GrammarPath')
  return (
    <Link
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200"
      href="/login"
      rel="noopener"
      target="_blank"
    >
      {t('signInToSave')}
      <ExternalLink aria-hidden="true" size={14} />
      <span className="sr-only"> {t('opensInNewTab')}</span>
    </Link>
  )
}
