import type { Word } from '@payload-types'

import { commonsFilePage } from '@/features/recordings/commons'
import { cleanText, httpsLink } from '@/lib/content'

/** A word's pronunciation on its page (#28): the recording plays in a plain audio element. */
export interface WordPronunciationViewModel {
  /** The recording's Wikimedia Commons page, which holds its author and license (#54). */
  commonsFileUrl: null | string
  hyphenation: null | string
  ipa: null | string
  /** https only; Vashabid stores no audio. */
  recordingUrl: null | string
}

export interface WordDetailPronunciationViewModel {
  /** The word's own DWDS page (https only), for its DWDS outside link. */
  dwdsUrl: null | string
  pronunciation: WordPronunciationViewModel
}

export function toPronunciationViewModel(word: Word): WordDetailPronunciationViewModel {
  const recordingUrl = httpsLink(word.recordingUrl)
  return {
    dwdsUrl: httpsLink(word.dwdsUrl),
    pronunciation: {
      commonsFileUrl: commonsFilePage(recordingUrl),
      hyphenation: cleanText(word.hyphenation),
      ipa: cleanText(word.ipa),
      recordingUrl,
    },
  }
}
