import type { HeardWord } from '@/lib/speech'

/** A pause between two words that is this long or longer is long: the learner searched for words. */
export const LONG_PAUSE_SECONDS = 2

export interface SpeakingMeasures {
  /** In seconds; null without a long pause. */
  longestPause: null | number
  longPauses: number
  words: number
  /** Null where too little was said to tell. */
  wordsPerMinute: null | number
}

/**
 * How fluently somebody spoke, from the times of the words the speech service heard, one list for each recording: the
 * words per minute over the time from the first word to the last, and the pauses between words. Silence before the
 * first word is not counted: the exam gives no time to prepare, and the recording may begin before the answer.
 */
export function measure(recordings: readonly (readonly HeardWord[])[]): SpeakingMeasures {
  let words = 0
  let seconds = 0
  const pauses: number[] = []
  for (const heard of recordings) {
    words += heard.length
    if (heard.length > 1) seconds += heard[heard.length - 1].end - heard[0].start
    for (let index = 1; index < heard.length; index += 1) {
      const pause = heard[index].start - heard[index - 1].end
      if (pause >= LONG_PAUSE_SECONDS) pauses.push(Math.round(pause * 10) / 10)
    }
  }
  return {
    longestPause: pauses.length > 0 ? Math.max(...pauses) : null,
    longPauses: pauses.length,
    words,
    wordsPerMinute: words > 1 && seconds > 0 ? Math.round((words / seconds) * 60) : null,
  }
}
