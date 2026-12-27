import type { Example } from '@payload-types'

import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { toSentenceRecording, type SentenceRecording } from '@/features/recordings/sentence-recording'
import { sentenceSegments, wordsInSentence, type SentenceSegment } from '@/features/words/sentence-links-view-model'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { cleanText } from '@/lib/content'
import { banglaTranslationOf } from '@/lib/content/reviewed-bangla'

/** One of a grammar topic's own example sentences on its page (#31). */
export interface GrammarTopicExampleViewModel extends SentenceRecording {
  /** The reviewed Bangla translation (#43). */
  banglaTranslation?: string
  englishTranslation: null | string
  germanSentence: string
  id: number
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
}

type HideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

/**
 * A topic's examples in Wörter's order (the stored order); one without a
 * German sentence is left out. Each links its words to their word pages
 * (`sentenceWords`: the published, active words its token links point at).
 * With "hide vulgar and offensive words" on, a sentence that contains such
 * a word is hidden, and counted.
 */
export function toGrammarTopicExamples(
  examples: readonly Example[],
  options: HideOption = { hideVulgarAndOffensiveWords: false },
  sentenceWords: readonly SentenceWord[] = [],
  /** Rearranges the examples after Wörter's order (the grammar path: within the vocabulary first). */
  arrange: (ordered: Example[]) => Example[] = (ordered) => ordered,
): { examples: GrammarTopicExampleViewModel[]; hidden: number } {
  const wordsByID = new Map(sentenceWords.map((word) => [word.id, word] as const))
  let hidden = 0
  const shown = arrange([...examples].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)))
    .flatMap((example) => {
      const germanSentence = cleanText(example.germanSentence)
      if (!germanSentence) return []
      if (hidesExample(wordsInSentence(example.tokenLinks, wordsByID), options)) {
        hidden++
        return []
      }
      return [
        {
          ...banglaTranslationOf(example),
          englishTranslation: cleanText(example.english?.translation),
          germanSentence,
          id: example.id,
          ...toSentenceRecording(example),
          segments: sentenceSegments(germanSentence, trimmedLinks(example), wordsByID, null),
        },
      ]
    })
  return { examples: shown, hidden }
}

/** The token links of the trimmed sentence: spans shift by the leading whitespace trimmed off. */
function trimmedLinks(example: Example): Example['tokenLinks'] {
  const shift = example.germanSentence.length - example.germanSentence.trimStart().length
  if (shift === 0) return example.tokenLinks
  return (example.tokenLinks ?? []).map((token) => ({ ...token, end: token.end - shift, start: token.start - shift }))
}
