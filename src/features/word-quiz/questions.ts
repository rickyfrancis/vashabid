import { isHiddenWord, type LabelledWord } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import { grammaticalCaseNames, type GrammaticalCase, type GrammaticalNumber } from '@/features/words/forms'
import type { WordDetailPageViewModel } from '@/features/words/types'

type Article = 'das' | 'der' | 'die'

type Synonyms = readonly Pick<WordDetailPageViewModel['wordSynonyms']['synonyms'][number], 'slug' | 'term'>[]

/** What a question is made from: a part of the word page's view model. */
export interface QuizWord {
  article: WordDetailPageViewModel['article']
  examples: readonly (Pick<WordDetailPageViewModel['examples'][number], 'banglaTranslation' | 'englishTranslation' | 'germanSentence' | 'id'> & {
    segments: readonly { current?: true; text: string }[]
  })[]
  fixedPrepositions: readonly Pick<
    WordDetailPageViewModel['fixedPrepositions'][number],
    'display' | 'english' | 'grammaticalCase' | 'preposition'
  >[]
  headword: string
  lemma: string
  meanings: readonly { englishTerms: readonly string[]; synonyms: Synonyms }[]
  noun: null | Pick<NonNullable<WordDetailPageViewModel['noun']>, 'allArticles' | 'cases' | 'pluralIssue' | 'pluralOnly' | 'singularOnly'>
  preposition: null | Pick<NonNullable<WordDetailPageViewModel['preposition']>, 'caseNote' | 'governedCases'>
  pronunciation: Pick<WordDetailPageViewModel['pronunciation'], 'commonsFileUrl' | 'recordingUrl'>
  slug: string
  support: { english: { meanings: readonly string[] } }
  topSynonyms: { synonyms: Synonyms }
  verb: null | Pick<
    NonNullable<WordDetailPageViewModel['verb']>,
    'meaningPatterns' | 'objectCases' | 'prepositions' | 'reflexive' | 'separablePrefix'
  >
  wordSynonyms: { synonyms: Synonyms }
  wordType: WordDetailPageViewModel['wordType']
}

/** A word of the same type and a similar rank, whose meaning could be a wrong option. */
export interface MeaningCandidate extends LabelledWord {
  /** Its English meanings, the first one first. */
  english: readonly string[]
  lemma: string
  /** Its meanings, with their English terms. */
  meanings?: readonly (NonNullable<LabelledWord['meanings']>[number] & {
    englishTerms?: null | readonly { term?: null | string }[]
  })[]
  rank: number
  slug: string
  /** The words it names as its synonyms. */
  synonyms: readonly string[]
}

export type WordQuizQuestion =
  | { answer: string; german: string; options: string[]; type: 'meaning' }
  | { answer: Article; noun: string; type: 'article' }
  | {
      accepted: string[]
      /** Every accepted form, as the case table shows them. */
      answer: string
      grammaticalCase: GrammaticalCase
      /** Without its article, which is part of the answer. */
      noun: string
      number: GrammaticalNumber
      type: 'case-form'
    }
  | {
      answer: string
      german: string
      /** In which meaning a verb or adjective takes the case. */
      meaning: null | string
      of: 'phrase' | 'preposition'
      options: string[]
      type: 'case'
    }
  | {
      accepted: string[]
      after: string
      answer: string
      banglaTranslation?: string
      before: string
      /** The word's dictionary form. */
      hint: string
      translation: null | string
      type: 'gap'
    }
  | {
      /** The words after the first, in the example's order. */
      answer: string[]
      banglaTranslation?: string
      /** The closing mark. */
      end: string
      /** The first word, which is given. */
      start: string
      translation: string
      type: 'order'
      /** The words to put in order. */
      words: string[]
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

/** The words of an English term. */
const wordsOf = (term: string) => term.split(/[\s-]+/).filter(Boolean)

/** Whether all the words of one term are words of the other: "idiot" and "complete idiot". */
function contains(one: string, other: string): boolean {
  const [fewer, more] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.length - b.length)
  return fewer.every((word) => more.includes(word))
}

/**
 * The word as written and as it may be written down. Wörter keeps a
 * plural-only noun as "die Eltern (pl.)", without a gender, and a word of
 * several forms as "kein / keine".
 */
function writtenForms({ article, headword, lemma, noun }: QuizWord) {
  if (/\(pl\.\)$/.test(headword)) {
    const bare = headword.replace(/\s*\(pl\.\)$/, '').replace(/^(der|die|das) /, '')
    return { accepted: [bare, `die ${bare}`], hint: bare, prompt: `die ${bare}`, shown: `die ${bare}` }
  }
  if (headword.includes(' / ')) {
    return { accepted: headword.split(' / '), hint: headword, prompt: headword, shown: headword }
  }
  const articles = article ? [...new Set([article, ...(noun?.allArticles ?? [])])] : []
  return {
    accepted: [...new Set([headword, lemma, ...articles.map((other) => `${other} ${headword}`)])],
    hint: lemma,
    // Without the article, which the next question may ask.
    prompt: headword,
    shown: article ? `${article} ${headword}` : headword,
  }
}

/** A German word as synonym lists are compared: no case, no article. */
const german = (term: string) => term.toLowerCase().replace(/^(der|die|das|sich) /, '')

/** Whether the word names the candidate as a synonym, or the candidate the word. */
function areSynonyms(word: QuizWord): (candidate: MeaningCandidate) => boolean {
  const named = [...word.meanings, word.wordSynonyms, word.topSynonyms].flatMap(({ synonyms }) => synonyms)
  const slugs = new Set(named.map((synonym) => synonym.slug))
  const terms = new Set(named.map((synonym) => german(synonym.term)))
  const own = new Set([word.lemma, ...writtenForms(word).accepted].map(german))

  return (candidate) =>
    slugs.has(candidate.slug) ||
    terms.has(german(candidate.lemma)) ||
    candidate.synonyms.some((synonym) => own.has(german(synonym)))
}

/** All a candidate's English: its meanings and each meaning's terms. */
function englishOf({ english, meanings }: MeaningCandidate): string[] {
  const terms = (meanings ?? []).flatMap((meaning) => (meaning.englishTerms ?? []).map((row) => row.term ?? ''))
  return comparable([...english, ...terms])
}

function meaningQuestion(
  word: QuizWord,
  candidates: readonly MeaningCandidate[],
  hide: boolean,
): null | WordQuizQuestion {
  const answer = word.support.english.meanings[0]
  if (!answer) return null
  const own = comparable([...word.support.english.meanings, ...word.meanings.flatMap((m) => m.englishTerms)])
  const synonym = areSynonyms(word)
  const pool = [...candidates]
    .filter((candidate) => candidate.slug !== word.slug && !(hide && isHiddenWord(candidate)) && !synonym(candidate))
    .sort((a, b) => a.rank - b.rank || a.slug.localeCompare(b.slug, 'en'))
  const taken = new Set(own)
  // What no further option may contain, or be contained in.
  const near = [...own]
  const wrong: string[] = []

  while (wrong.length < 3 && pool.length > 0) {
    const [candidate] = pool.splice(pick(`${word.slug}:wrong:${wrong.length}`, pool.length), 1)
    const terms = englishOf(candidate)
    const shown = comparable(candidate.english.slice(0, 1))
    if (shown.length === 0 || terms.some((term) => taken.has(term))) continue
    if (shown.some((term) => near.some((other) => contains(term, other)))) continue
    for (const term of terms) taken.add(term)
    near.push(...shown)
    wrong.push(candidate.english[0])
  }
  if (wrong.length < 3) return null

  const options = [...wrong]
  options.splice(pick(`${word.slug}:place`, 4), 0, answer)
  return { answer, german: writtenForms(word).prompt, options, type: 'meaning' }
}

function articleQuestion(word: QuizWord): null | WordQuizQuestion {
  const { article, noun } = word
  if (word.wordType !== 'noun' || !article || noun?.pluralOnly) return null
  if (noun?.allArticles.some((other) => other !== article)) return null
  return { answer: article, noun: word.headword, type: 'article' }
}

/** The forms of a case table's cell ("den Männern / den Mannen") that start with der, die or das. */
function definiteForms(cell: null | string): string[] {
  return (cell ?? '').split(' / ').filter((form) => /^(der|die|das|den|dem|des) \S+$/.test(form))
}

/** What a case question asks for. The genitive plural is left out: it is rare, and its noun is the nominative's. */
const askedForms = [
  ['accusative', 'singular'],
  ['dative', 'singular'],
  ['genitive', 'singular'],
  ['dative', 'plural'],
] as const

/**
 * A noun with its article in one case, where that differs from the
 * nominative. A noun that changes in the accusative singular (den Menschen),
 * which few do, is asked for its accusative or dative singular.
 */
function caseFormQuestion(word: QuizWord): null | WordQuizQuestion {
  const { article, noun } = word
  if (word.wordType !== 'noun' || !article || !noun) return null
  if (noun.allArticles.some((other) => other !== article)) return null

  const bare = noun.pluralOnly ? writtenForms(word).hint : word.headword
  const formsOf = (grammaticalCase: GrammaticalCase, number: GrammaticalNumber) =>
    definiteForms(noun.cases.find((row) => row.grammaticalCase === grammaticalCase)?.[number] ?? null)
  // The table must be that of the noun the page shows.
  if (!formsOf('nominative', noun.pluralOnly ? 'plural' : 'singular').includes(`${article} ${bare}`)) return null

  const forms = askedForms
    .filter(([, number]) => number === 'singular' || !(noun.singularOnly || noun.pluralIssue))
    .map(([grammaticalCase, number]) => ({ accepted: formsOf(grammaticalCase, number), grammaticalCase, number }))
    .filter(({ accepted, number }) => {
      const nominative = formsOf('nominative', number)
      return accepted.length > 0 && !accepted.some((form) => nominative.includes(form))
    })
  const accusative = formsOf('accusative', 'singular')
  const changes = accusative.length > 0 && accusative.every((form) => !form.endsWith(` ${bare}`))
  const pool = changes ? forms.filter((form) => form.number === 'singular' && form.grammaticalCase !== 'genitive') : forms
  if (pool.length === 0) return null

  const asked = pool[pick(`${word.slug}:case`, pool.length)]
  return { ...asked, answer: asked.accepted.join(' / '), noun: bare, type: 'case-form' }
}

const caseName = (grammaticalCase: GrammaticalCase) => grammaticalCaseNames[grammaticalCase]
const askedCases = ['accusative', 'dative', 'genitive'] as const
const bothCases = `${caseName('accusative')} oder ${caseName('dative')}`

/** The case a preposition takes. Without one clear answer, no question. */
function prepositionCaseQuestion(word: QuizWord): null | WordQuizQuestion {
  const { caseNote, governedCases } = word.preposition ?? { caseNote: null, governedCases: [] }
  const twoWay = governedCases.length === 2 && governedCases.includes('accusative') && governedCases.includes('dative')
  if (governedCases.length !== 1 && !twoWay) return null

  // "In everyday speech often used with Dativ": not the answer, but not wrong either.
  const noted = askedCases.filter((name) => !governedCases.includes(name) && caseNote?.includes(caseName(name)))
  const fits = (name: (typeof askedCases)[number]) => noted.includes(name) || governedCases.includes(name)
  const options = askedCases.filter((name) => !noted.includes(name)).map(caseName)
  if (twoWay || !(fits('accusative') && fits('dative'))) options.push(bothCases)
  if (options.length < 3) return null

  return {
    answer: twoWay ? bothCases : caseName(governedCases[0]),
    german: word.headword,
    meaning: null,
    of: 'preposition',
    options,
    type: 'case',
  }
}

const twoWayPrepositions = ['an', 'auf', 'hinter', 'in', 'neben', 'über', 'unter', 'vor', 'zwischen']
/** A verb pattern of the dictionary that is one preposition with its case: "with auf (+ accusative) ‘someone’". */
const prepositionPattern = /^with (\p{L}+) \(\+ (accusative|dative)\)( ‘[^’]*’)?$/u
/** The longest meaning shown with a question. */
const MAX_MEANING_LENGTH = 120

/** The verb as the dictionary lists it; Wörter doesn't say which meanings of it are reflexive. */
function verbName({ lemma, verb }: QuizWord): string {
  if (!verb?.reflexive) return lemma
  return `${verb.reflexive.use === 'only' ? 'sich' : '(sich)'} ${lemma}`
}

/** What a verb or an adjective takes a case with, as the dictionary gives it. */
function phraseWithCase(word: QuizWord): null | { german: string; grammaticalCase: GrammaticalCase; meaning: null | string } {
  const { fixedPrepositions, verb } = word
  const patterns = (verb?.meaningPatterns ?? []).flatMap(({ englishMeaning, pattern }) =>
    englishMeaning && englishMeaning.length <= MAX_MEANING_LENGTH ? [{ meaning: englishMeaning, pattern }] : [],
  )
  for (const { meaning, pattern } of patterns) {
    const [, preposition, grammaticalCase] = prepositionPattern.exec(pattern) ?? []
    if (!twoWayPrepositions.includes(preposition)) continue
    // einziehen in: the dictionary says dative, the sentences accusative.
    if (verb?.prepositions.some((row) => row.preposition === preposition && row.grammaticalCase && row.grammaticalCase !== grammaticalCase)) continue
    return { german: `${verbName(word)} ${preposition}`, grammaticalCase: grammaticalCase as GrammaticalCase, meaning }
  }

  // The dictionary lists one object of several (erklären: dative), and the measured cases alone have mistakes: both must agree.
  const [measured, ...others] = verb?.objectCases ?? []
  if (measured && measured !== 'accusative' && others.length === 0) {
    const found = patterns.find(({ pattern }) => {
      const named = pattern.replace(/\([^)]*\)|‘[^’]*’/g, '').match(/\b(accusative|dative|genitive)\b/g) ?? []
      return pattern.startsWith(`with ${measured}`) && named.every((name) => name === measured)
    })
    if (found) return { german: verbName(word), grammaticalCase: measured, meaning: found.meaning }
  }

  if (word.wordType !== 'adjective') return null
  for (const { display, english, grammaticalCase, preposition } of fixedPrepositions) {
    if (!grammaticalCase || !twoWayPrepositions.includes(preposition)) continue
    return { german: display.replace(/ \+ \p{L}+$/u, ''), grammaticalCase, meaning: english }
  }
  return null
}

function phraseCaseQuestion(word: QuizWord): null | WordQuizQuestion {
  const phrase = phraseWithCase(word)
  if (!phrase) return null
  return {
    answer: caseName(phrase.grammaticalCase),
    german: phrase.german,
    meaning: phrase.meaning,
    of: 'phrase',
    options: askedCases.map(caseName),
    type: 'case',
  }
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
  const bangla = example.banglaTranslation ? { banglaTranslation: example.banglaTranslation } : {}
  return { accepted, after, answer: form, ...bangla, before, translation: example.englishTranslation }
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
  return { ...pool[pick(`${word.slug}:gap`, pool.length)], hint: writtenForms(word).hint, type: 'gap' }
}

const orderableSentence = /^[\p{L}\p{N}]+([-'’]\p{L}+)*( [\p{L}\p{N}]+([-'’]\p{L}+)*){3,7}[.!?]$/u
/** Words whose two sides can change places. */
const joiners = ['aber', 'denn', 'oder', 'sondern', 'sowie', 'und']

/** The words in another order, always the same for the same word page. */
function shuffled(words: readonly string[], text: string): string[] {
  const left = [...words]
  const order: string[] = []
  while (left.length > 0) order.push(...left.splice(pick(`${text}:${order.length}`, left.length), 1))
  while (order.join(' ') === words.join(' ')) order.push(order.shift()!)
  return order
}

/**
 * A shown example of 4 to 8 words to put in order. Its first word is given
 * and it has one clause, so that few other orders are right; its translation
 * says which one is meant. Never the sentence of the gap.
 */
function orderQuestion(word: QuizWord, gap: null | WordQuizQuestion): null | WordQuizQuestion {
  const gapSentence = gap?.type === 'gap' ? `${gap.before}${gap.answer}${gap.after}`.trim() : null
  const sentences = [...word.examples]
    .sort((a, b) => a.id - b.id)
    .flatMap(({ banglaTranslation, englishTranslation, germanSentence }) => {
      const sentence = germanSentence.trim()
      if (!englishTranslation || sentence === gapSentence || !orderableSentence.test(sentence)) return []
      const [start, ...answer] = sentence.slice(0, -1).split(' ')
      if (new Set(answer).size === 1 || answer.some((part) => joiners.includes(part))) return []
      return [{ answer, ...(banglaTranslation ? { banglaTranslation } : {}), end: sentence.slice(-1), start, translation: englishTranslation }]
    })
  if (sentences.length === 0) return null
  const sentence = sentences[pick(`${word.slug}:order`, sentences.length)]
  return { ...sentence, type: 'order', words: shuffled(sentence.answer, `${word.slug}:words`) }
}

function listeningQuestion(word: QuizWord): null | WordQuizQuestion {
  const { commonsFileUrl, recordingUrl } = word.pronunciation
  if (!recordingUrl) return null
  const { accepted, shown } = writtenForms(word)
  return {
    accepted,
    answer: shown,
    commonsFileUrl,
    recordingUrl,
    type: 'listening',
  }
}

/**
 * The word page's quiz (#224, #274): at most one question of each type and
 * one about cases, in order, each only where the word has the data for it.
 * `candidates` supply the meaning question's wrong options.
 */
export function makeWordQuiz(
  word: QuizWord,
  candidates: readonly MeaningCandidate[],
  options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> = { hideVulgarAndOffensiveWords: false },
): WordQuizQuestion[] {
  const gap = gapQuestion(word)
  return [
    meaningQuestion(word, candidates, options.hideVulgarAndOffensiveWords),
    articleQuestion(word),
    caseFormQuestion(word) ?? prepositionCaseQuestion(word) ?? phraseCaseQuestion(word),
    gap,
    orderQuestion(word, gap),
    listeningQuestion(word),
  ].filter((question) => question !== null)
}
