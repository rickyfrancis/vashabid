/**
 * What the token linker reads of a word: its identity in the list (rank,
 * batch, part of speech) and its forms. The shape of a stored word and of the
 * Wörter import's prepared word alike, so the same derivation runs on both.
 */
export interface LinkableWordSource {
  adjective?: {
    comparative?: null | string
    declension?: null | readonly { form?: null | string }[]
    superlative?: null | string
  } | null
  batch?: null | number
  /** Wörter's forms seen in its corpora (lower-case), a measured figure. */
  formsSeen?: null | readonly string[]
  headword: string
  lemma: string
  noun?: {
    cases?: null | readonly { form?: null | string }[]
    genitive?: null | string
    /** The prepared word's plural. */
    plural?: null | string
  } | null
  /** The stored word's plural. */
  pluralForm?: null | string
  rank?: null | number
  verb?: {
    conjugation?: null | readonly { form?: null | string; tense?: null | string }[]
    partizip2?: null | string
    praeteritum?: null | string
    present3sg?: null | string
    separablePrefix?: null | string
  } | null
  wordType: string
}

/** A separable verb's form written apart: the finite verb and its particle (*fängt … an*). */
export interface SplitForm {
  finite: string
  particle: string
}

/** Every spelling a word is linked by: single words, and a separable verb's split forms. */
export interface LinkableForms {
  forms: string[]
  splitForms: SplitForm[]
}

/** The articles Wörter writes before a case or declension form (*den Frauen*). */
const ARTICLE =
  /^\(?(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|kein|keine|keinen|keinem|keiner|keines)\)?\s+/u

/** The tenses whose cells start with the finite verb (and end with a separable particle). */
const SIMPLE_TENSES = new Set(['present', 'preterite', 'subjunctive-1', 'subjunctive-2', 'imperative'])

/** Auxiliaries of the compound tenses: not forms of the verb itself. */
const AUXILIARIES = new Set(['haben', 'sein', 'werden', 'worden'])

/** Endings a comparative or superlative takes when declined (*größere*, *besten*). */
const ADJECTIVE_ENDINGS = ['e', 'em', 'en', 'er', 'es']

/** Wörter writes alternatives in one cell (`geh! / gehe!`); an imperative ends with `!`. */
function alternatives(value: null | string | undefined): string[] {
  return (value ?? '')
    .split(' / ')
    .map((part) => part.replaceAll('!', '').trim())
    .filter((part) => part.length > 0)
}

function withoutArticle(form: string): string {
  return form.replace(ARTICLE, '').trim()
}

function words(cell: string): string[] {
  return cell.split(/\s+/u).filter((word) => word.length > 0)
}

function nounForms(source: LinkableWordSource): string[] {
  const noun = source.noun
  return [
    source.pluralForm,
    noun?.plural,
    noun?.genitive,
    ...(noun?.cases ?? []).map((row) => row.form),
  ]
    .flatMap(alternatives)
    .map(withoutArticle)
}

function adjectiveForms(source: LinkableWordSource): string[] {
  const adjective = source.adjective
  if (!adjective) return []
  const comparatives = alternatives(adjective.comparative)
  const superlatives = alternatives(adjective.superlative).map((form) => form.replace(/^am\s+/u, ''))
  // Declined: *größere*, *größten* (*am größten* → größt-).
  const stems = [...comparatives, ...superlatives.map((form) => form.replace(/en$/u, ''))]
  return [
    ...comparatives,
    ...superlatives,
    ...stems.flatMap((stem) => ADJECTIVE_ENDINGS.map((ending) => stem + ending)),
    ...(adjective.declension ?? []).map((row) => row.form).flatMap(alternatives).map(withoutArticle),
  ]
}

/**
 * A verb's forms from its conjugation cells: the finite verb of a simple
 * tense (with its particle apart, for a separable verb), and the participle
 * or infinitive of a compound tense (*bin gegangen*, *werde gehen*), never
 * the auxiliary.
 */
function verbForms(source: LinkableWordSource): LinkableForms {
  const verb = source.verb
  if (!verb) return { forms: [], splitForms: [] }
  const prefix = verb.separablePrefix?.trim() || null
  const forms: string[] = []
  const splitForms: SplitForm[] = []

  const addFinite = (cell: string) => {
    // The imperative's Sie (*fangen Sie an*) is no part of the verb.
    const [finite, ...rest] = words(cell).filter((word, index) => index === 0 || word !== 'Sie')
    if (!finite) return
    if (rest.length === 0) forms.push(finite)
    else if (prefix && rest.join(' ') === prefix) splitForms.push({ finite, particle: prefix })
  }

  for (const cell of verb.conjugation ?? []) {
    for (const form of alternatives(cell.form)) {
      if (SIMPLE_TENSES.has(cell.tense ?? '')) addFinite(form)
      else forms.push(...words(form).slice(1).filter((word) => !AUXILIARIES.has(word)))
    }
  }
  for (const form of [verb.present3sg, verb.praeteritum].flatMap(alternatives)) addFinite(form)
  forms.push(...alternatives(verb.partizip2))
  if (prefix) forms.push(...joinedSeparableForms(source.lemma, prefix, splitForms))
  return { forms, splitForms }
}

/**
 * A separable verb's forms joined to its prefix, as in a subordinate clause
 * (*dass es anfängt*), and its infinitive with *zu* (*anzufangen*).
 */
function joinedSeparableForms(lemma: string, prefix: string, splitForms: readonly SplitForm[]): string[] {
  const joinedPrefix = prefix.replaceAll(' ', '')
  const zuInfinitive = lemma.startsWith(joinedPrefix)
    ? [`${joinedPrefix}zu${lemma.slice(joinedPrefix.length)}`]
    : []
  return [...splitForms.map((split) => joinedPrefix + split.finite), ...zuInfinitive]
}

/**
 * Wörter's forms seen are lower-case: a noun's are capitalised. A separable
 * verb's finite forms without the prefix (*fängt* of anfangen) are left out:
 * alone they are another verb's, and with the particle they are split forms.
 */
function formsSeen(source: LinkableWordSource): string[] {
  const noun = /^\p{Lu}/u.test(source.lemma)
  const prefix = source.verb?.separablePrefix?.replaceAll(' ', '') || null
  return (source.formsSeen ?? [])
    .map((form) => form.trim())
    .filter((form) => form.length > 0 && (!prefix || form.startsWith(prefix)))
    .map((form) => (noun ? form.charAt(0).toUpperCase() + form.slice(1) : form))
}

/**
 * Every form a word is linked by: its lemma and headword, its case forms,
 * declension and comparison, its conjugation and the forms Wörter saw in its
 * corpora.
 */
export function linkableForms(source: LinkableWordSource): LinkableForms {
  const verb = verbForms(source)
  const forms = [
    source.lemma,
    ...alternatives(source.headword).map(withoutArticle),
    ...nounForms(source),
    ...adjectiveForms(source),
    ...verb.forms,
    ...formsSeen(source),
  ].filter((form) => form.length > 0 && !/\s/u.test(form))
  return { forms: [...new Set(forms)], splitForms: verb.splitForms }
}
