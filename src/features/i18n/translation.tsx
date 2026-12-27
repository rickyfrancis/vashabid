'use client'

import { useSupportMode } from './support-mode-provider'

interface TranslationProps {
  bangla?: null | string
  /** For each language's paragraph. */
  className?: string
  english: null | string
}

function InSupportLanguage({ bangla, className, english }: TranslationProps & { bangla: string }) {
  const { supportMode } = useSupportMode()
  const showBangla = supportMode !== 'en'

  return (
    <>
      {english && supportMode !== 'bn' ? (
        <p className={className} lang="en">
          {english}
        </p>
      ) : null}
      {showBangla ? (
        <p className={className} lang="bn">
          {bangla}
        </p>
      ) : null}
    </>
  )
}

/**
 * A German sentence's translation in the support language (#43): English,
 * Bangla or both, and English where there is no reviewed Bangla.
 */
export function Translation({ bangla, className, english }: TranslationProps) {
  if (bangla) return <InSupportLanguage bangla={bangla} className={className} english={english} />
  if (!english) return null
  return (
    <p className={className} lang="en">
      {english}
    </p>
  )
}
