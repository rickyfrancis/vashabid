import type { ReadingSentence } from '@payload-types'

import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { sentenceSegments, wordsInSentence } from '@/features/words/sentence-links-view-model'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { cleanText } from '@/lib/content'
import type { ReadingSentenceViewModel } from './types'

type HideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

/** The token links of the trimmed sentence: spans shift by the leading whitespace trimmed off. */
function trimmedLinks(sentence: ReadingSentence): ReadingSentence['tokenLinks'] {
  const shift = sentence.germanSentence.length - sentence.germanSentence.trimStart().length
  if (shift === 0) return sentence.tokenLinks
  return (sentence.tokenLinks ?? []).map((token) => ({ ...token, end: token.end - shift, start: token.start - shift }))
}

/**
 * A batch's reading sentences as the reading page lists them: in Wörter's
 * order (the stored order), each linking its words to their word pages
 * (`sentenceWords`: the words its token links point at). With "hide vulgar
 * and offensive words" on, a sentence that contains such a word is hidden,
 * and counted. The one place the list is made, so comprehensible input
 * (#38) can sort it by the learner's vocabulary.
 */
export function toReadingSentences(
  sentences: readonly ReadingSentence[],
  options: HideOption = { hideVulgarAndOffensiveWords: false },
  sentenceWords: readonly SentenceWord[] = [],
): { hidden: number; sentences: ReadingSentenceViewModel[] } {
  const wordsByID = new Map(sentenceWords.map((word) => [word.id, word] as const))
  let hidden = 0
  const shown = [...sentences]
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id - b.id)
    .flatMap((sentence): ReadingSentenceViewModel[] => {
      const germanSentence = cleanText(sentence.germanSentence)
      if (!germanSentence) return []
      if (hidesExample(wordsInSentence(sentence.tokenLinks, wordsByID), options)) {
        hidden++
        return []
      }
      return [
        {
          englishTranslation: cleanText(sentence.english?.translation),
          germanSentence,
          id: sentence.id,
          kind: sentence.kind,
          recordingUrl: cleanText(sentence.recordingUrl),
          segments: sentenceSegments(germanSentence, trimmedLinks(sentence), wordsByID, null),
        },
      ]
    })
  return { hidden, sentences: shown }
}
