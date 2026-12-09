import type { Example } from '@payload-types'

import { cleanText } from '@/lib/content'

/** One of a grammar topic's own example sentences on its page (#31). */
export interface GrammarTopicExampleViewModel {
  englishTranslation: null | string
  germanSentence: string
  recordingUrl: null | string
}

/** A topic's examples in Wörter's order (the stored order); one without a German sentence is left out. */
export function toGrammarTopicExamples(examples: readonly Example[]): GrammarTopicExampleViewModel[] {
  return [...examples]
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    .flatMap((example) => {
      const germanSentence = cleanText(example.germanSentence)
      if (!germanSentence) return []
      return [
        {
          englishTranslation: cleanText(example.english?.translation),
          germanSentence,
          recordingUrl: cleanText(example.recordingUrl),
        },
      ]
    })
}
