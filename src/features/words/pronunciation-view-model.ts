import type { Word } from '@payload-types'

import { cleanText, httpsLink } from '@/lib/content'

/** A word's pronunciation on its page (#28): the recording plays in a plain audio element. */
export interface WordPronunciationViewModel {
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
  return {
    dwdsUrl: httpsLink(word.dwdsUrl),
    pronunciation: {
      hyphenation: cleanText(word.hyphenation),
      ipa: cleanText(word.ipa),
      recordingUrl: httpsLink(word.recordingUrl),
    },
  }
}
