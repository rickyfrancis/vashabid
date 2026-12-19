'use client'

import { AudioLines } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { ComponentProps } from 'react'

import { buttonStyles } from '@/components/ui'
import { useOrigin } from '@/features/exam-area/origin-link'
import type { SentenceRef } from './choice'

/**
 * A link to the shadowing page (#87), opening on a sentence if it names one.
 * A plain `<a>`, not a `Link`: the browser takes what a page may do from the
 * page it loads, and only this one may ask for the microphone
 * (`recordingPages` in the security headers).
 */
export function ShadowingLink({ from, sentence, ...props }: Omit<ComponentProps<'a'>, 'href'> & { from?: 'exam'; sentence?: SentenceRef }) {
  const locale = useLocale()
  // Kept while moving inside the sections the exam frame holds.
  const origin = useOrigin()
  const opened = from ?? origin
  // `from`: opened from the exam plan, which gives the page its frame and a way back (#170).
  const query = [sentence ? `sentence=${sentence}` : null, opened ? `from=${opened}` : null].filter(Boolean).join('&')
  return <a {...props} href={`/${locale}/shadowing${query ? `?${query}` : ''}`} />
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
