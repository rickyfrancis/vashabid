import type { ReadingSentence } from '@payload-types'

import { judgeSentence, sortSentences } from '@/features/learning/comprehensible'
import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { toSentenceRecording } from '@/features/recordings/sentence-recording'
import { sentenceSegments, wordsInSentence } from '@/features/words/sentence-links-view-model'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { cleanText } from '@/lib/content'
import type { ReadingSentenceViewModel } from './types'

type HideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

/** Who reads the page (#38): the words they know with comprehensible input on, and their read sentences. */
export interface ReadingLearnerView {
  /** The words comprehensible input judges against; null with it off. */
  knownWords: null | ReadonlySet<number>
  /** A learner's read sentences; null for a visitor. */
  readIds: null | ReadonlySet<number>
}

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
 * and counted.
 * With comprehensible input on (`knownWords`, #38), each sentence with token
 * links is judged with no word fixed: comprehensible sentences (at most one
 * unknown list word, the new word) first, then by unknown words, read
 * sentences after the unread ones of their group; the new word is
 * highlighted and unknown words marked. A learner's sentences carry their
 * read state whether the option is on or off.
 */
export function toReadingSentences(
  sentences: readonly ReadingSentence[],
  options: HideOption = { hideVulgarAndOffensiveWords: false },
  sentenceWords: readonly SentenceWord[] = [],
  { knownWords, readIds }: ReadingLearnerView = { knownWords: null, readIds: null },
): { hidden: number; readCount: null | number; sentences: ReadingSentenceViewModel[] } {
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
      const tokenLinks = trimmedLinks(sentence)
      const judgement =
        knownWords && tokenLinks && tokenLinks.length > 0 ? judgeSentence(tokenLinks, knownWords, null) : null
      return [
        {
          ...(judgement
            ? { comprehension: { comprehensible: judgement.comprehensible, unknownWords: judgement.unknownWords } }
            : {}),
          englishTranslation: cleanText(sentence.english?.translation),
          germanSentence,
          id: sentence.id,
          kind: sentence.kind,
          ...(readIds ? { read: readIds.has(sentence.id) } : {}),
          ...toSentenceRecording(sentence),
          segments: sentenceSegments(
            germanSentence,
            tokenLinks,
            wordsByID,
            null,
            judgement ? { newWord: judgement.newWordTokens, unknown: judgement.unknownTokens } : undefined,
          ),
        },
      ]
    })
  if (!knownWords) return { hidden, readCount: null, sentences: shown }

  const sorted = sortSentences(
    shown.map((sentence) => ({ judgement: sentence.comprehension ?? null, read: sentence.read, sentence })),
  ).map((entry) => entry.sentence)
  const readCount = readIds ? shown.filter((sentence) => sentence.read).length : null
  return { hidden, readCount, sentences: sorted }
}
