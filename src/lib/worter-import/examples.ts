import type { ImportedCollection, ImportReferences } from './imported-collection'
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

/** An example as the Wörter import writes it. */
export interface PreparedExample {
  /** Null where Wörter has none (most news sentences). */
  englishTranslation: null | string
  /** The single source of the sentence's text; its token links are made from it. */
  germanSentence: string
  /** The word's import key, the kind and the German sentence: the example's identity across imports. */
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
  /** The import key of the word the example belongs to. */
  word: string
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

function wordID(example: PreparedExample, references: ImportReferences): number {
  const id = references.words?.get(example.word)
  if (id === undefined) {
    throw new Error(`Example ${example.importKey} needs the word ${example.word}, which is not loaded`)
  }
  return id
}

/** An example's imported fields, as the import writes them (create and update). */
function importedExampleFields(example: PreparedExample, references: ImportReferences) {
  return {
    english: { translation: example.englishTranslation },
    germanSentence: example.germanSentence,
    kind: example.kind,
    meaningId: example.meaningId,
    news: {
      articleUrl: example.newsArticleUrl,
      date: toDateValue(example.newsDate),
    },
    order: example.order,
    recordingUrl: example.recordingUrl,
    scores: {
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
      englishTranslation: english.translation ?? null,
      germanSentence: source.germanSentence ?? null,
      kind: source.kind ?? null,
      meaningId: source.meaningId ?? null,
      newsArticleUrl: news.articleUrl ?? null,
      newsDate: dayOf(news.date),
      order: source.order ?? null,
      otherWordsMaxBatch: scores.otherWordsMaxBatch ?? null,
      recordingUrl: source.recordingUrl ?? null,
      unknownWords: scores.unknownWords ?? null,
      word: relationshipID(source.word) ?? null,
      ...tokenLinksValues(source),
    }
  },
  title: (doc) => String(doc.germanSentence ?? ''),
  updateData: importedExampleFields,
}
