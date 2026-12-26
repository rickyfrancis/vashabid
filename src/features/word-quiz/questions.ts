import { isHiddenWord, type LabelledWord } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import type { WordDetailPageViewModel } from '@/features/words/types'

type Article = 'das' | 'der' | 'die'

/** What a question is made from: a part of the word page's view model. */
export interface QuizWord {
  article: WordDetailPageViewModel['article']
  examples: readonly (Pick<WordDetailPageViewModel['examples'][number], 'englishTranslation' | 'germanSentence' | 'id'> & {
    segments: readonly { current?: true; text: string }[]
  })[]
  headword: string
  lemma: string
  meanings: readonly { englishTerms: readonly string[] }[]
  noun: null | Pick<NonNullable<WordDetailPageViewModel['noun']>, 'allArticles' | 'pluralOnly'>
  pronunciation: Pick<WordDetailPageViewModel['pronunciation'], 'commonsFileUrl' | 'recordingUrl'>
  slug: string
  support: { english: { meanings: readonly string[] } }
  verb: null | Pick<NonNullable<WordDetailPageViewModel['verb']>, 'separablePrefix'>
  wordType: WordDetailPageViewModel['wordType']
}

/** A word of the same type and a similar rank, whose meaning could be a wrong option. */
export interface MeaningCandidate extends LabelledWord {
  /** Its English meanings, the first one first. */
  english: readonly string[]
  rank: number
  slug: string
}

export type WordQuizQuestion =
  | { answer: string; german: string; options: string[]; type: 'meaning' }
  | { answer: Article; noun: string; type: 'article' }
  | {
      accepted: string[]
      after: string
      answer: string
      before: string
      /** The word's dictionary form. */
      hint: string
      translation: null | string
      type: 'gap'
    }
  | { accepted: string[]; answer: string; commonsFileUrl: null | string; recordingUrl: string; type: 'listening' }

/**
 * A number below `count` that depends only on the text (FNV-1a, then a final
 * mix), so server and browser make the same quiz and a reload keeps it.
 */
function pick(text: string, count: number): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return ((hash ^ (hash >>> 16)) >>> 0) % count
}

/** An English term as compared: no case, brackets, article or "to". A list counts as each of its terms. */
function comparable(terms: readonly string[]): string[] {
  return terms
    .flatMap((term) =>
      term
        .toLowerCase()
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .split(/[;,/]/),
    )
    .map((term) =>
      term
        .replace(/[.!?"“”]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^(to|a|an|the) /, ''),
    )
    .filter(Boolean)
}

function headwordWithArticle({ article, headword }: QuizWord): string {
  return article ? `${article} ${headword}` : headword
}

function meaningQuestion(
  word: QuizWord,
  candidates: readonly MeaningCandidate[],
  hide: boolean,
): null | WordQuizQuestion {
  const answer = word.support.english.meanings[0]
  if (!answer) return null
  const taken = new Set(comparable([...word.support.english.meanings, ...word.meanings.flatMap((m) => m.englishTerms)]))
  const pool = [...candidates]
    .filter((candidate) => candidate.slug !== word.slug && !(hide && isHiddenWord(candidate)))
    .sort((a, b) => a.rank - b.rank || a.slug.localeCompare(b.slug, 'en'))
  const wrong: string[] = []

  while (wrong.length < 3 && pool.length > 0) {
    const [candidate] = pool.splice(pick(`${word.slug}:wrong:${wrong.length}`, pool.length), 1)
    const terms = comparable(candidate.english)
    if (terms.length === 0 || terms.some((term) => taken.has(term))) continue
    for (const term of terms) taken.add(term)
    wrong.push(candidate.english[0])
  }
  if (wrong.length < 3) return null

  const options = [...wrong]
  options.splice(pick(`${word.slug}:place`, 4), 0, answer)
  // Without the article, which the next question may ask.
  return { answer, german: word.headword, options, type: 'meaning' }
}

function articleQuestion(word: QuizWord): null | WordQuizQuestion {
  const { article, noun } = word
  if (word.wordType !== 'noun' || !article || noun?.pluralOnly) return null
  if (noun?.allArticles.some((other) => other !== article)) return null
  return { answer: article, noun: word.headword, type: 'article' }
}

const letterOrHyphen = /[\p{L}\p{N}-]/u
const oneWord = /^\p{L}+(-\p{L}+)*$/u

/** The gap a shown example gives; null unless exactly one whole written word of it is the page's word. */
function gapIn(word: QuizWord, example: QuizWord['examples'][number]) {
  const marked = example.segments.flatMap((segment, index) => (segment.current ? [index] : []))
  if (marked.length !== 1) return null
  const [at] = marked
  const form = example.segments[at].text
  const textOf = (segments: QuizWord['examples'][number]['segments']) => segments.map((segment) => segment.text).join('')
  const before = textOf(example.segments.slice(0, at))
  const after = textOf(example.segments.slice(at + 1))
  if (!oneWord.test(form) || letterOrHyphen.test(before.slice(-1)) || letterOrHyphen.test(after.slice(0, 1))) return null
  // The same word elsewhere in the sentence would give it away.
  const others = `${before} ${after}`.toLowerCase().split(/[^\p{L}\p{N}-]+/u)
  if (others.includes(form.toLowerCase())) return null
  // A separable verb without its prefix is only half of it: the other half stands elsewhere.
  const prefix = word.verb?.separablePrefix
  if (prefix && !form.toLowerCase().startsWith(prefix.toLowerCase())) return null

  const sentenceStart = /(^|[.!?…:]["'“”«»)]?\s+)["'„“‚‘«»(–-]*\s*$/u.test(before)
  const small = form.charAt(0).toLowerCase() + form.slice(1)
  const accepted = sentenceStart && word.wordType !== 'noun' && small !== form ? [form, small] : [form]
  return { accepted, after, answer: form, before, translation: example.englishTranslation }
}

function gapQuestion(word: QuizWord): null | WordQuizQuestion {
  // By id: comprehensible input sorts the examples by what the learner knows.
  const gaps = [...word.examples]
    .sort((a, b) => a.id - b.id)
    .map((example) => gapIn(word, example))
    .filter((gap) => gap !== null)
  const changed = gaps.filter((gap) => gap.answer.toLowerCase() !== word.lemma.toLowerCase())
  const pool = changed.length > 0 ? changed : gaps
  if (pool.length === 0) return null
  return { ...pool[pick(`${word.slug}:gap`, pool.length)], hint: word.lemma, type: 'gap' }
}

function listeningQuestion(word: QuizWord): null | WordQuizQuestion {
  const { commonsFileUrl, recordingUrl } = word.pronunciation
  if (!recordingUrl) return null
  const articles = word.article ? [...new Set([word.article, ...(word.noun?.allArticles ?? [])])] : []
  return {
    accepted: [...new Set([word.headword, word.lemma, ...articles.map((article) => `${article} ${word.headword}`)])],
    answer: headwordWithArticle(word),
    commonsFileUrl,
    recordingUrl,
    type: 'listening',
  }
}

/**
 * The word page's quiz (#224): at most one question of each type, in order,
 * each only where the word has the data for it. `candidates` supply the
 * meaning question's wrong options.
 */
export function makeWordQuiz(
  word: QuizWord,
  candidates: readonly MeaningCandidate[],
  options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> = { hideVulgarAndOffensiveWords: false },
): WordQuizQuestion[] {
  return [
    meaningQuestion(word, candidates, options.hideVulgarAndOffensiveWords),
    articleQuestion(word),
    gapQuestion(word),
    listeningQuestion(word),
  ].filter((question) => question !== null)
}
