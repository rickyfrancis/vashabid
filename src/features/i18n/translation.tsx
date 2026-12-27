'use client'

import type { ReactNode } from 'react'

import { useSupportMode } from './support-mode-provider'

interface SupportContent {
  /** Null where there is no reviewed Bangla. */
  bangla: ReactNode
  english: ReactNode
}

function InMode({ bangla, english }: SupportContent) {
  const { supportMode } = useSupportMode()

  return (
    <>
      {supportMode !== 'bn' ? english : null}
      {supportMode !== 'en' ? bangla : null}
    </>
  )
}

/**
 * Content in the support language (#43): English, Bangla or both, and English
 * where there is no reviewed Bangla. Only with Bangla does it need the support mode.
 */
export function InSupportLanguage({ bangla, english }: SupportContent) {
  return bangla ? <InMode bangla={bangla} english={english} /> : english
}

/** A German sentence's or phrase's translation in the support language, a paragraph per language. */
export function Translation({ bangla, className, english }: { bangla?: null | string; className?: string; english: null | string }) {
  return (
    <InSupportLanguage
      bangla={
        bangla ? (
          <p className={className} lang="bn">
            {bangla}
          </p>
        ) : null
      }
      english={
        english ? (
          <p className={className} lang="en">
            {english}
          </p>
        ) : null
      }
    />
  )
}
