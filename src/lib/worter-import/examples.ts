import { exampleGrammarValues, importedExampleGrammar } from './example-grammar'
import type { ImportedCollection, ImportReferences } from './imported-collection'
import { recordingCreditData, recordingCreditValues, type PreparedRecordingCredit } from './recording-credit'
import { storedTokenLinks, tokenLinksValues, type PreparedTokenLink } from './token-links'

/**
 * What kind of sentence an example is, derived from the Wörter source it came
 * from (the source itself is not kept).
 */
export const exampleKinds = [
  'learner-sentence',
  'dictionary-example',
  'film-tv-line',
  'news-sentence',
] as const

export type ExampleKind = (typeof exampleKinds)[number]

export const exampleKindNames: Record<ExampleKind, string> = {
  'dictionary-example': 'Dictionary example',
  'film-tv-line': 'Film and TV line',
  'learner-sentence': 'Learner sentence',
  'news-sentence': 'News sentence',
}

/** The example kind of each Wörter source (the source itself is not kept). */
const kindsBySource: Record<string, ExampleKind> = {
  'leipzig-news': 'news-sentence',
  opensubtitles: 'film-tv-line',
  tatoeba: 'learner-sentence',
  verbformen: 'dictionary-example',
  wiktionary: 'dictionary-example',
  'wiktionary-de': 'dictionary-example',
  'wiktionary-en': 'dictionary-example',
}

/** The example kind of a Wörter source; an unknown source stops prepare. */
export function exampleKindOfSource(source: string, what: string): ExampleKind {
  const kind = kindsBySource[source]
  if (!kind) throw new Error(`Unknown Wörter example source "${source}" for ${what}`)
  return kind
}

/**
 * An example as the Wörter import writes it. It belongs to a word (Wörter's
 * `examples`) or to a grammar topic (Wörter's `grammar_examples`): exactly
 * one of `word` and `grammarTopic`. The recording's credit is absent in bundles
 * prepared before #54: load treats it as none.
 */
export interface PreparedExample extends Partial<PreparedRecordingCredit> {
  /**
   * The highest batch of all the sentence's words, as Wörter links them: from
   * this batch on a learner knows every word (a measured figure; Wörter's
   * `min_batch`, grammar examples only). Absent in bundles prepared before
   * #31, like the other grammar fields: load treats them as none.
   */
  allWordsMaxBatch?: null | number
  /** Null where Wörter has none (most news sentences). */
  englishTranslation: null | string
  /** The single source of the sentence's text; its token links are made from it. */
  germanSentence: string
  /** Import key (Wörter's topic id) of the grammar topic the example belongs to; null for a word's example. */
  grammarTopic?: null | string
  /**
   * Import keys of the grammar topics found in the sentence, in learning
   * order (Wörter's `example_grammar`); a grammar example carries its own topic.
   */
  grammarTopics?: string[]
  /**
   * The example's identity across imports: the word's import key, the kind
   * and the German sentence; for a grammar example, the topic id and the
   * German sentence.
   */
  importKey: string
  kind: ExampleKind
  /** The meaning id (#22) of the word's meaning the example shows, if Wörter names one. */
  meaningId: null | string
  /** A news sentence's article link. */
  newsArticleUrl: null | string
  /** A news sentence's date (`YYYY-MM-DD`). */
  newsDate: null | string
  /** Position among the word's examples, in Wörter's order. */
  order: number
  /** i+1 score: the highest batch of the sentence's other words (a measured figure). */
  otherWordsMaxBatch: null | number
  recordingUrl: null | string
  /** Each word of the sentence linked to its list word (#24); absent in bundles prepared before. */
  tokens?: PreparedTokenLink[]
  /** i+1 score: how many of the sentence's words are unknown (a measured figure). */
  unknownWords: null | number
  /** The import key of the word the example belongs to; null for a grammar example. */
  word: null | string
}

type Data = Record<string, unknown>

/**
 * An example's import key: its word's import key, its kind and its German
 * sentence. The kind is part of it so that one sentence a word has as two
 * kinds (Wörter's *Sieger*: a learner sentence and a news sentence) are two
 * examples whose keys never depend on each other or on their order: a
 * re-import without one of them archives that one and leaves the other alone.
 */
export function exampleImportKey(wordImportKey: string, kind: ExampleKind, germanSentence: string): string {
  return `${wordImportKey}|${kind}|${germanSentence}`
}

/** A grammar example's import key: its topic's id (the topic's import key) and its German sentence. */
export function grammarExampleImportKey(topicImportKey: string, germanSentence: string): string {
  return `${topicImportKey}|${germanSentence}`
}

/** A news date is stored at noon UTC, so it reads as the same day in every time zone. */
function toDateValue(date: null | string): null | string {
  return date === null ? null : `${date}T12:00:00.000Z`
}

/** The day of a stored date, as prepare writes it. */
function dayOf(value: unknown): null | string {
  return typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : null
}

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

function wordID(example: PreparedExample, references: ImportReferences): null | number {
  if (example.word === null) return null
  const id = references.words?.get(example.word)
  if (id === undefined) {
    throw new Error(`Example ${example.importKey} needs the word ${example.word}, which is not loaded`)
  }
  return id
}

/** An example's imported fields, as the import writes them (create and update). */
function importedExampleFields(example: PreparedExample, references: ImportReferences) {
  return {
    ...importedExampleGrammar(example, references),
    english: { translation: example.englishTranslation },
    germanSentence: example.germanSentence,
    kind: example.kind,
    meaningId: example.meaningId,
    news: {
      articleUrl: example.newsArticleUrl,
      date: toDateValue(example.newsDate),
    },
    order: example.order,
    ...recordingCreditData(example),
    recordingUrl: example.recordingUrl,
    scores: {
      allWordsMaxBatch: example.allWordsMaxBatch ?? null,
      otherWordsMaxBatch: example.otherWordsMaxBatch,
      unknownWords: example.unknownWords,
    },
    tokenLinks: storedTokenLinks(example.tokens, references),
    word: wordID(example, references),
  }
}

/**
 * Examples take part in re-imports by their import key (the word's import
 * key, the kind and the German sentence). The word is a relationship: written and
 * fingerprinted as the stored id of the word, from the words loaded before.
 */
export const importedExamples: ImportedCollection<PreparedExample> = {
  collection: 'examples',
  createData: (example, references) => ({
    ...importedExampleFields(example, references),
    _status: 'published',
    importKey: example.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => {
    const english = (source.english as Data | null | undefined) ?? {}
    const news = (source.news as Data | null | undefined) ?? {}
    const scores = (source.scores as Data | null | undefined) ?? {}
    return {
      ...exampleGrammarValues(source),
      allWordsMaxBatch: scores.allWordsMaxBatch ?? null,
      englishTranslation: english.translation ?? null,
      germanSentence: source.germanSentence ?? null,
      kind: source.kind ?? null,
      meaningId: source.meaningId ?? null,
      newsArticleUrl: news.articleUrl ?? null,
      newsDate: dayOf(news.date),
      order: source.order ?? null,
      otherWordsMaxBatch: scores.otherWordsMaxBatch ?? null,
      ...recordingCreditValues(source),
      recordingUrl: source.recordingUrl ?? null,
      unknownWords: scores.unknownWords ?? null,
      word: relationshipID(source.word) ?? null,
      ...tokenLinksValues(source),
    }
  },
  // Virtual, one read of the word each: too much over every example.
  derivedFields: ['batch', 'rank'],
  title: (doc) => String(doc.germanSentence ?? ''),
  updateData: importedExampleFields,
}
