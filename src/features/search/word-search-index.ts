import type { Word } from '@payload-types'

import { linkableForms } from '@/features/token-links'

import { foldSearchKey } from './search-keys'

/** One stored search key (a row of the index's arrays). */
export interface SearchKeyRow {
  key: string
}

/**
 * A word's search index: every spelling a learner may search it by, folded
 * (`foldSearchKey`), in the tiers search ranks by. Derived from the word's
 * own fields on every save, never typed, and not part of the fingerprint.
 */
export interface WordSearchIndex {
  /** The headword and the lemma: an exact match ranks first. */
  headwords: SearchKeyRow[]
  /** Every inflected form: case forms, declension, comparison, conjugation. */
  forms: SearchKeyRow[]
  /**
   * The support-language terms (English, approved Bangla): each term whole
   * and each of its words, so a term matches as a whole word.
   */
  meanings: SearchKeyRow[]
}

/** The fields the index is derived from. */
export type WordSearchSource = Partial<
  Pick<
    Word,
    | 'adjective'
    | 'bangla'
    | 'english'
    | 'formsSeen'
    | 'headword'
    | 'lemma'
    | 'noun'
    | 'pluralForm'
    | 'review'
    | 'verb'
    | 'wordType'
  >
>

/**
 * The articles Wörter writes before a case or declension form (*den Frauen*,
 * *keinem guten*), also in parentheses where the noun may go without one
 * (*(das) Deutsch*).
 */
const ARTICLE = /^\(?(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|kein|keine|keinen|keinem|keiner|keines)\)?\s+/iu

/** Wörter writes alternatives in one cell: `geh! / gehe!`. */
function alternatives(value: null | string | undefined): string[] {
  return (value ?? '').split(' / ')
}

/** A form as written, and without its article: *den Frauen*, *Frauen*. */
function withoutArticle(form: string): string[] {
  const bare = form.trim().replace(ARTICLE, '')
  return bare === form.trim() ? [form] : [form, bare]
}

/** A superlative as written and without its *am*: *am besten*, *besten*. */
function withoutAm(form: string): string[] {
  const bare = form.trim().replace(/^am\s+/iu, '')
  return bare === form.trim() ? [form] : [form, bare]
}

function keyRows(values: string[], exclude: Set<string> = new Set()): SearchKeyRow[] {
  const keys = new Set(values.map(foldSearchKey).filter((key) => key && !exclude.has(key)))
  return [...keys].map((key) => ({ key }))
}

function nounForms(word: WordSearchSource): string[] {
  return [word.pluralForm, word.noun?.genitive, ...(word.noun?.cases ?? []).map((row) => row.form)]
    .flatMap(alternatives)
    .flatMap(withoutArticle)
}

function adjectiveForms(adjective: WordSearchSource['adjective']): string[] {
  if (!adjective) return []
  return [
    ...alternatives(adjective.comparative),
    ...alternatives(adjective.superlative).flatMap(withoutAm),
    ...(adjective.declension ?? []).map((row) => row.form).flatMap(alternatives).flatMap(withoutArticle),
  ]
}

/**
 * The forms of a separable verb that Wörter's conjugation doesn't write: the
 * finite verb joined to its prefix, as in a subordinate clause (*dass er
 * anfängt*, *anfing*), and the infinitive with *zu* (*anzufangen*).
 */
function joinedSeparableForms(lemma: string, prefix: string, finiteForms: string[]): string[] {
  const prefixKey = foldSearchKey(prefix).replaceAll(' ', '')
  if (!prefixKey) return []
  const joined = finiteForms.flatMap((form) => {
    const [finite, ...particle] = foldSearchKey(form).split(' ')
    return particle.length > 0 && particle.join('') === prefixKey ? [prefixKey + finite] : []
  })
  const lemmaKey = foldSearchKey(lemma)
  const zuInfinitive = lemmaKey.startsWith(prefixKey) ? [`${prefixKey}zu${lemmaKey.slice(prefixKey.length)}`] : []
  return [...joined, ...zuInfinitive]
}

function verbForms(word: WordSearchSource): string[] {
  const { verb } = word
  if (!verb) return []
  const forms = [
    verb.present3sg,
    verb.praeteritum,
    verb.partizip2,
    ...(verb.conjugation ?? []).map((cell) => cell.form),
  ].flatMap(alternatives)
  return verb.separablePrefix
    ? [...forms, ...joinedSeparableForms(word.lemma ?? '', verb.separablePrefix, forms)]
    : forms
}

/**
 * English terms, and Bangla ones only once Bangla is approved, so a pending
 * translation can't be found by searching for it. The romanized helper is a
 * slash-separated list of aids.
 */
function supportTerms(word: WordSearchSource): string[] {
  const english = (word.english?.meanings ?? []).map((row) => row.meaning)
  if (word.review?.banglaReviewed !== true || !word.bangla) return english
  return [
    ...english,
    ...(word.bangla.meanings ?? []).map((row) => row.meaning),
    ...(word.bangla.romanizedHelper ?? '').split('/'),
  ]
}

function termKeys(term: string): string[] {
  const key = foldSearchKey(term)
  return [key, ...key.split(/[\s/]+/u)]
}

export function wordSearchIndex(word: WordSearchSource): WordSearchIndex {
  // The headword whole (*der / die / das*) as well as each alternative.
  const headwords = keyRows([
    word.headword ?? '',
    ...alternatives(word.headword).flatMap(withoutArticle),
    word.lemma ?? '',
  ])
  const headwordKeys = new Set(headwords.map((row) => row.key))
  return {
    forms: keyRows(
      [
        ...nounForms(word),
        ...adjectiveForms(word.adjective),
        ...verbForms(word),
        // Every form the token linker links by (#24), so the admin's relink finds its words here.
        ...linkableForms({ ...word, headword: word.headword ?? '', lemma: word.lemma ?? '', wordType: word.wordType ?? '' })
          .forms,
      ],
      headwordKeys,
    ),
    headwords,
    meanings: keyRows(supportTerms(word).flatMap(termKeys)),
  }
}

/** The word with its search index, as the save hook stores it. */
export function withSearchIndex<TWord extends WordSearchSource>(
  word: TWord,
): TWord & { searchIndex: WordSearchIndex } {
  return { ...word, searchIndex: wordSearchIndex(word) }
}
