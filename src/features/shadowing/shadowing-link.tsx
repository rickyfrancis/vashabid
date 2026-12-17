'use client'

import { AudioLines } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { ComponentProps } from 'react'

import { buttonStyles } from '@/components/ui'
import type { SentenceRef } from './choice'

/**
 * A link to the shadowing page (#87), opening on a sentence if it names one.
 * A plain `<a>`, not a `Link`: the browser takes what a page may do from the
 * page it loads, and only this one may ask for the microphone
 * (`recordingPages` in the security headers).
 */
export function ShadowingLink({ sentence, ...props }: Omit<ComponentProps<'a'>, 'href'> & { sentence?: SentenceRef }) {
  const locale = useLocale()
  return <a {...props} href={`/${locale}/shadowing${sentence ? `?sentence=${sentence}` : ''}`} />
}

/** "Shadow" on a sentence with a recording: opens a session on it. */
export function ShadowSentenceLink({ germanSentence, sentence }: { germanSentence: string; sentence: SentenceRef }) {
  const t = useTranslations('Shadowing')
  return (
    <ShadowingLink
      aria-label={t('shadowSentenceLabel', { sentence: germanSentence })}
      className={buttonStyles({ className: 'justify-self-start', size: 'sm', variant: 'secondary' })}
      sentence={sentence}
    >
      <AudioLines aria-hidden="true" size={16} />
      {t('shadowSentence')}
    </ShadowingLink>
  )
}
