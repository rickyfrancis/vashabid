import type { Example, Word } from '@payload-types'

import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { cleanText } from '@/lib/content'
import type { ExampleKind } from '@/lib/worter-import/examples'

import { toExampleGrammarTopics, type ExampleGrammarTopicViewModel } from './example-grammar-view-model'
import { shownMeanings } from './meanings-view-model'
import { sentenceSegments, wordsInSentence, type SentenceSegment } from './sentence-links-view-model'
import type { SentenceWord } from './sentence-word-repository'

/** An example on the word page (every kind but news sentences). */
export interface WordDetailExampleViewModel {
  englishTranslation: null | string
  germanSentence: string
  /** "Grammar in this sentence" (#31). */
  grammarTopics: ExampleGrammarTopicViewModel[]
  kind: Exclude<ExampleKind, 'news-sentence'>
  /** The number of the word's meaning it shows, as the meanings section numbers them. */
  meaningNumber: null | number
  recordingUrl: null | string
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
}

/** A news sentence in the word page's "seen in the news" section. */
export interface WordDetailNewsSentenceViewModel {
  articleUrl: null | string
  /** `YYYY-MM-DD`. */
  date: null | string
  englishTranslation: null | string
  germanSentence: string
  /** "Grammar in this sentence" (#31). */
  grammarTopics: ExampleGrammarTopicViewModel[]
  recordingUrl: null | string
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
  /** The news site, from the article link (derstandard.at). */
  source: null | string
}

export interface WordDetailExamplesViewModel {
  examples: WordDetailExampleViewModel[]
  /** Examples and news sentences left out by "hide vulgar and offensive words". */
  hiddenExamples: number
  newsSentences: WordDetailNewsSentenceViewModel[]
}

export type ExampleHideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

function siteOf(url: null | string): null | string {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** The token links of the trimmed sentence: spans shift by the leading whitespace trimmed off. */
function trimmedLinks(example: Example): Example['tokenLinks'] {
  const shift = example.germanSentence.length - example.germanSentence.trimStart().length
  if (shift === 0) return example.tokenLinks
  return (example.tokenLinks ?? []).map((token) => ({ ...token, end: token.end - shift, start: token.start - shift }))
}

function dayOf(value: null | string | undefined): null | string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null
}

/**
 * The word page's examples, in Wörter's order (the stored order), and its
 * news sentences apart. An example without a German sentence is left out; one
 * whose meaning id names none of the meanings the page shows is shown without
 * a meaning number.
 * Each sentence links its words to their word pages (#24's token links,
 * `sentenceWords` being the published, active words they point at).
 * With "hide vulgar and offensive words" on, a sentence is hidden when the
 * word or any word it contains is vulgar or offensive, itself or in any
 * meaning (#35's rule), and the page counts the hidden ones.
 */
export function toExamplesViewModel(
  word: Word,
  examples: readonly Example[],
  options: ExampleHideOption = { hideVulgarAndOffensiveWords: false },
  sentenceWords: readonly SentenceWord[] = [],
): WordDetailExamplesViewModel {
  const wordsByID = new Map(sentenceWords.map((entry) => [entry.id, entry] as const))
  // Numbered as the meanings section numbers them: empty meanings don't count.
  const meaningNumbers = new Map(shownMeanings(word).map((meaning, index) => [meaning.meaningId, index + 1] as const))
  const ordered = [...examples].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
  const view: WordDetailExamplesViewModel = { examples: [], hiddenExamples: 0, newsSentences: [] }

  for (const example of ordered) {
    const germanSentence = cleanText(example.germanSentence)
    if (!germanSentence) continue
    if (hidesExample([word, ...wordsInSentence(example.tokenLinks, wordsByID)], options)) {
      view.hiddenExamples++
      continue
    }
    const englishTranslation = cleanText(example.english?.translation)
    const segments = sentenceSegments(example.germanSentence.trim(), trimmedLinks(example), wordsByID, word.id)
    if (example.kind === 'news-sentence') {
      const articleUrl = cleanText(example.news?.articleUrl)
      view.newsSentences.push({
        articleUrl,
        date: dayOf(example.news?.date),
        englishTranslation,
        germanSentence,
        grammarTopics: toExampleGrammarTopics(example),
        recordingUrl: cleanText(example.recordingUrl),
        segments,
        source: siteOf(articleUrl),
      })
      continue
    }
    view.examples.push({
      englishTranslation,
      germanSentence,
      grammarTopics: toExampleGrammarTopics(example),
      kind: example.kind,
      meaningNumber: (example.meaningId && meaningNumbers.get(example.meaningId)) || null,
      recordingUrl: cleanText(example.recordingUrl),
      segments,
    })
  }
  return view
}
