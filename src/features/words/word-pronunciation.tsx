'use client'

import { AudioLines, VolumeX } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { CommonsCredit } from '@/features/recordings/recording-credit'
import type { WordPronunciationViewModel } from './pronunciation-view-model'

/** A word's IPA and hyphenation under its headword (#28): *hören* → [ˈhøːʁən] · hö·ren. */
export function WordPronunciation({ pronunciation }: { pronunciation: WordPronunciationViewModel }) {
  const t = useTranslations('WordPronunciation')
  const { hyphenation, ipa } = pronunciation
  if (!ipa && !hyphenation) return null

  return (
    <p className="mt-7 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-lg text-muted">
      {ipa ? (
        <span className="font-mono" data-testid="word-ipa" lang="de">
          <span className="sr-only">{t('ipaLabel')}: </span>
          {ipa}
        </span>
      ) : null}
      {ipa && hyphenation ? <span aria-hidden="true">·</span> : null}
      {hyphenation ? (
        <span data-testid="word-hyphenation" lang="de">
          <span className="sr-only">{t('hyphenationLabel')}: </span>
          {hyphenation}
        </span>
      ) : null}
    </p>
  )
}

/**
 * The word's pronunciation recording (#28), played in a plain audio element
 * that loads nothing until played: Vashabid stores no audio, only the link.
 * Its credit is its Wikimedia Commons page (#54).
 */
export function WordRecording({
  headword,
  pronunciation: { commonsFileUrl, recordingUrl },
}: {
  headword: string
  pronunciation: Pick<WordPronunciationViewModel, 'commonsFileUrl' | 'recordingUrl'>
}) {
  const t = useTranslations('WordPronunciation')

  if (!recordingUrl) {
    return (
      <div className="mt-7 rounded-2xl border border-dashed border-border-strong bg-surface/70 p-4" role="note">
        <div className="flex items-center gap-3">
          <VolumeX aria-hidden="true" className="text-muted" size={20} />
          <div>
            <p className="font-semibold text-foreground">{t('noRecordingTitle')}</p>
            <p className="mt-1 text-xs leading-5 text-muted">{t('noRecordingDescription')}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-7 rounded-2xl border border-border bg-surface/70 p-4">
      <p className="flex items-center gap-2 font-semibold text-foreground">
        <AudioLines aria-hidden="true" className="text-accent-700 dark:text-accent-300" size={18} />
        {t('recordingTitle')}
      </p>
      <div className="mt-3 grid gap-1.5">
        <audio
          aria-label={t('recordingLabel', { headword })}
          className="h-10 w-full"
          controls
          preload="none"
          src={recordingUrl}
        />
        <CommonsCredit fileUrl={commonsFileUrl} />
      </div>
    </div>
  )
}
