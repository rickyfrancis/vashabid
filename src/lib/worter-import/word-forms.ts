import { DatabaseSync } from 'node:sqlite'

import {
  grammaticalCases,
  grammaticalNumbers,
  nounArticles,
  type GrammaticalCase,
  type GrammaticalNumber,
  type NounArticle,
} from '@/features/words/forms'

/**
 * How nouns change, as the Wörter import writes them: one row per case form,
 * so search (#29) can index every form as it is.
 */
export interface PreparedNounForms {
  /** Every article the spelling takes (der / das Band), Wörter's order. */
  allArticles: NounArticle[]
  /** Wörter's article; a plural-only noun has one without a gender. */
  article: NounArticle | null
  /** The 8 case forms with their article, in Wörter's order. */
  cases: PreparedNounCase[]
  /** The noun has the rule's ending but not its gender. */
  genderException: boolean
  /** The import key (ending) of the gender rule the noun's ending follows. */
  genderRule: null | string
  genitive: null | string
  plural: null | string
  pluralIssue: null | string
  pluralOnly: boolean
  pluralPattern: null | string
  singularOnly: boolean
}

export interface PreparedNounCase {
  form: string
  grammaticalCase: GrammaticalCase
  number: GrammaticalNumber
}

/** The forms of one word, as `PreparedWord` carries them. */
export interface PreparedWordForms {
  noun?: PreparedNounForms
}

interface FormsWordRow {
  article: null | string
  articles_all: null | string
  display: string
  gender_exception: null | number
  gender_rule: null | string
  genitive: null | string
  id: number
  plural: null | string
  plural_issue: null | string
  plural_only: null | number
  plural_pattern: null | string
  pos: string
  rank: number
  singular_only: null | number
}

interface NounCaseRow {
  case: string
  form: string
  number: string
  word_id: number
}

/** Wörter's German case names. */
const worterCases: Record<string, GrammaticalCase> = {
  Akkusativ: 'accusative',
  Dativ: 'dative',
  Genitiv: 'genitive',
  Nominativ: 'nominative',
}

const worterNumbers: Record<string, GrammaticalNumber> = {
  Plural: 'plural',
  Singular: 'singular',
}

function known<T extends string>(
  values: Record<string, T>,
  value: string,
  what: string,
  display: string,
): T {
  const mapped = values[value]
  if (!mapped) throw new Error(`Unknown Wörter ${what} "${value}" for ${display}`)
  return mapped
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function toArticle(value: null | string, display: string): NounArticle | null {
  const article = text(value)
  if (article === null) return null
  if (!(nounArticles as readonly string[]).includes(article)) {
    throw new Error(`Unknown Wörter article "${article}" for ${display}`)
  }
  return article as NounArticle
}

function toArticles(value: null | string, display: string): NounArticle[] {
  if (text(value) === null) return []
  const parsed: unknown = JSON.parse(value as string)
  if (!Array.isArray(parsed)) {
    throw new Error(`Wörter articles of ${display} are not a list`)
  }
  const articles = parsed.map((entry) => toArticle(String(entry), display))
  return [...new Set(articles.filter((article) => article !== null))]
}

function groupByWord<TRow extends { word_id: number }>(rows: TRow[]): Map<number, TRow[]> {
  const grouped = new Map<number, TRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.word_id) ?? []
    list.push(row)
    grouped.set(row.word_id, list)
  }
  return grouped
}

function toNounForms(word: FormsWordRow, cases: NounCaseRow[]): PreparedNounForms {
  return {
    allArticles: toArticles(word.articles_all, word.display),
    article: toArticle(word.article, word.display),
    cases: cases.map((row) => ({
      form: row.form.trim(),
      grammaticalCase: known(worterCases, row.case, 'case', word.display),
      number: known(worterNumbers, row.number, 'number', word.display),
    })),
    genderException: word.gender_exception === 1,
    genderRule: text(word.gender_rule),
    genitive: text(word.genitive),
    plural: text(word.plural),
    pluralIssue: text(word.plural_issue),
    pluralOnly: word.plural_only === 1,
    pluralPattern: text(word.plural_pattern),
    singularOnly: word.singular_only === 1,
  }
}

/**
 * Reads the forms of every word from Wörter's `words` columns and its form
 * tables (`noun_cases`, `noun_patterns`), by rank. Opens the database
 * read-only.
 */
export function readWordForms(databasePath: string): Map<number, PreparedWordForms> {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const words = database
      .prepare(
        `SELECT w.id, w.rank, w.display, w.pos, w.article, w.articles_all, w.plural, w.genitive,
                w.plural_only, w.singular_only,
                p.gender_rule, p.gender_exception, p.plural_pattern, p.plural_issue
         FROM words w LEFT JOIN noun_patterns p ON p.word_id = w.id`,
      )
      .all() as unknown as FormsWordRow[]
    const nounCases = groupByWord(
      database
        .prepare(`SELECT word_id, "case", number, form FROM noun_cases ORDER BY word_id, sort`)
        .all() as unknown as NounCaseRow[],
    )

    const forms = new Map<number, PreparedWordForms>()
    for (const word of words) {
      const wordForms: PreparedWordForms = {}
      if (word.pos === 'noun') wordForms.noun = toNounForms(word, nounCases.get(word.id) ?? [])
      forms.set(word.rank, wordForms)
    }
    return forms
  } finally {
    database.close()
  }
}
