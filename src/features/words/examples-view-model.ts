import type { Example, Word } from '@payload-types'

import { judgeSentence, sortSentences, type SentenceJudgement } from '@/features/learning/comprehensible'
import { hidesExample } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { toSentenceRecording, type SentenceRecording } from '@/features/recordings/sentence-recording'
import { cleanText } from '@/lib/content'
import { banglaTranslationOf } from '@/lib/content/reviewed-bangla'
import type { ExampleKind } from '@/lib/worter-import/examples'

import { toExampleGrammarTopics, type ExampleGrammarTopicViewModel } from './example-grammar-view-model'
import { shownMeanings } from './meanings-view-model'
import { sentenceSegments, wordsInSentence, type SentenceSegment } from './sentence-links-view-model'
import type { SentenceWord } from './sentence-word-repository'

/** How a sentence reads for the learner, with comprehensible input on (#38). */
export type SentenceComprehension = Pick<SentenceJudgement, 'comprehensible' | 'unknownWords'>

/** An example on the word page (every kind but news sentences). */
export interface WordDetailExampleViewModel extends SentenceRecording {
  /** The reviewed Bangla translation, for a reader who wants Bangla. */
  banglaTranslation?: string
  /** With comprehensible input on and token links to judge by: how it reads for the learner. */
  comprehension?: SentenceComprehension
  englishTranslation: null | string
  germanSentence: string
  /** "Grammar in this sentence" (#31). */
  grammarTopics: ExampleGrammarTopicViewModel[]
  id: number
  kind: Exclude<ExampleKind, 'news-sentence'>
  /** The number of the word's meaning it shows, as the meanings section numbers them. */
  meaningNumber: null | number
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
}

/** A news sentence in the word page's "seen in the news" section. */
export interface WordDetailNewsSentenceViewModel extends SentenceRecording {
  articleUrl: null | string
  banglaTranslation?: string
  /** With comprehensible input on and token links to judge by: how it reads for the learner. */
  comprehension?: SentenceComprehension
  /** `YYYY-MM-DD`. */
  date: null | string
  englishTranslation: null | string
  germanSentence: string
  /** "Grammar in this sentence" (#31). */
  grammarTopics: ExampleGrammarTopicViewModel[]
  id: number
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
 * With comprehensible input on (`knownWords`: the words the learner knows,
 * #38), each sentence with token links is judged with the page's word as
 * the one being learnt: comprehensible sentences come first, then by unknown
 * words, the page's word is marked as the new word and unknown words are
 * marked. A sentence without token links keeps its place, unmarked. With it
 * off (`null`), the plain view.
 */
export function toExamplesViewModel(
  word: Word,
  examples: readonly Example[],
  options: ExampleHideOption = { hideVulgarAndOffensiveWords: false },
  sentenceWords: readonly SentenceWord[] = [],
  knownWords: null | ReadonlySet<number> = null,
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
    const tokenLinks = trimmedLinks(example)
    const judgement =
      knownWords && tokenLinks && tokenLinks.length > 0 ? judgeSentence(tokenLinks, knownWords, word.id) : null
    const segments = sentenceSegments(
      example.germanSentence.trim(),
      tokenLinks,
      wordsByID,
      word.id,
      judgement ? { newWord: judgement.newWordTokens, unknown: judgement.unknownTokens } : undefined,
    )
    const comprehension = judgement
      ? { comprehension: { comprehensible: judgement.comprehensible, unknownWords: judgement.unknownWords } }
      : {}
    if (example.kind === 'news-sentence') {
      const articleUrl = cleanText(example.news?.articleUrl)
      view.newsSentences.push({
        articleUrl,
        ...banglaTranslationOf(example),
        ...comprehension,
        date: dayOf(example.news?.date),
        englishTranslation,
        germanSentence,
        grammarTopics: toExampleGrammarTopics(example),
        id: example.id,
        ...toSentenceRecording(example),
        segments,
        source: siteOf(articleUrl),
      })
      continue
    }
    view.examples.push({
      ...banglaTranslationOf(example),
      ...comprehension,
      englishTranslation,
      germanSentence,
      grammarTopics: toExampleGrammarTopics(example),
      id: example.id,
      kind: example.kind,
      meaningNumber: (example.meaningId && meaningNumbers.get(example.meaningId)) || null,
      ...toSentenceRecording(example),
      segments,
    })
  }
  if (!knownWords) return view
  return { ...view, examples: sortedByComprehension(view.examples), newsSentences: sortedByComprehension(view.newsSentences) }
}

function sortedByComprehension<Sentence extends { comprehension?: SentenceComprehension }>(
  sentences: readonly Sentence[],
): Sentence[] {
  return sortSentences(sentences.map((sentence) => ({ judgement: sentence.comprehension ?? null, sentence }))).map(
    (entry) => entry.sentence,
  )
}
