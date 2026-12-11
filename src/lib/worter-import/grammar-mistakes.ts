import type { DatabaseSync } from 'node:sqlite'

import type { ImportedCollection, ImportReferences } from './imported-collection'

/** Where Wörter has a mistake from: LanguageTool's rules, or Wörter's own. */
export const grammarMistakeSources = ['languagetool', 'worter'] as const
/**
 * Why a mistake matters (or not) to a learner, Wörter's values. `learner` and
 * `vocabulary` are the learner-relevant ones; the others are LanguageTool
 * rules about typos, style, names and the like.
 */
export const grammarMistakeRelevances = [
  'learner',
  'vocabulary',
  'typo',
  'spelling-rule',
  'idiom',
  'loanword',
  'rare-word',
  'abbreviation',
  'advanced',
  'style',
  'proper-name',
] as const

export type GrammarMistakeSource = (typeof grammarMistakeSources)[number]
export type GrammarMistakeRelevance = (typeof grammarMistakeRelevances)[number]

/** A grammar mistake as the Wörter import writes it (#33). */
export interface PreparedGrammarMistake {
  category: null | string
  /** Import keys of the words a learner confuses with the right ones (*schon* for *schön*). */
  confusedWords: string[]
  /** The whole sentence corrected, where Wörter has it. */
  correct: null | string
  /** What replaces the wrong part. */
  correction: null | string
  englishMessage: null | string
  germanMessage: null | string
  /** Wörter's id of the mistake: its identity across imports. */
  importKey: string
  learnerRelevant: boolean
  /** An https link to the rule's page; Wörter's other links are left out. */
  link: null | string
  relevance: GrammarMistakeRelevance
  /** Import keys of the words that are right in the mistake's sentences. */
  rightWords: string[]
  ruleId: null | string
  source: GrammarMistakeSource
  title: null | string
  /** Import key (Wörter's topic id) of the grammar topic it belongs to. */
  topic: null | string
  /** The wrong sentence, the wrong part in `[brackets]`. */
  wrong: null | string
}

interface MistakeRow {
  category: null | string
  correct: null | string
  correction: null | string
  id: number
  learner_relevant: number
  message_de: null | string
  message_en: null | string
  relevance: string
  rule_id: null | string
  source: string
  title: null | string
  topic_id: null | string
  url: null | string
  wrong: null | string
}

interface MistakeWordRow {
  mistake_id: number
  role: 'confused' | 'right'
  word_id: number
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

function httpsLink(value: null | string): null | string {
  const link = text(value)
  if (link === null) return null
  try {
    return new URL(link).protocol === 'https:' ? link : null
  } catch {
    return null
  }
}

function known<T extends string>(values: readonly T[], value: string, what: string, row: MistakeRow): T {
  const trimmed = value.trim()
  if (!(values as readonly string[]).includes(trimmed)) {
    throw new Error(`Unknown Wörter mistake ${what} "${trimmed}" for grammar mistake ${row.id}`)
  }
  return trimmed as T
}

/**
 * prepare: Wörter's `grammar_mistakes` and `grammar_mistake_words` →
 * grammar mistakes, by Wörter's id. Words are named by their import key; a
 * topic or word Wörter doesn't have, or an unknown source or relevance, stops
 * prepare.
 */
export function readGrammarMistakes(
  database: DatabaseSync,
  wordImportKeys: ReadonlyMap<number, string>,
  topicImportKeys: ReadonlySet<string>,
): PreparedGrammarMistake[] {
  const rows = database
    .prepare(
      `SELECT id, topic_id, source, rule_id, category, title, message_de, message_en, wrong, correction, correct, url,
              learner_relevant, relevance
       FROM grammar_mistakes ORDER BY id`,
    )
    .all() as unknown as MistakeRow[]
  const wordRows = database
    .prepare('SELECT mistake_id, word_id, role FROM grammar_mistake_words ORDER BY rowid')
    .all() as unknown as MistakeWordRow[]

  const wordsOf = new Map<number, { confused: string[]; right: string[] }>()
  for (const row of wordRows) {
    const importKey = wordImportKeys.get(row.word_id)
    if (importKey === undefined) {
      throw new Error(`Grammar mistake ${row.mistake_id} names word ${row.word_id}, which Wörter does not have`)
    }
    const words = wordsOf.get(row.mistake_id) ?? { confused: [], right: [] }
    const list = row.role === 'right' ? words.right : words.confused
    if (!list.includes(importKey)) list.push(importKey)
    wordsOf.set(row.mistake_id, words)
  }

  return rows.map((row) => {
    const topic = text(row.topic_id)
    if (topic !== null && !topicImportKeys.has(topic)) {
      throw new Error(`Grammar mistake ${row.id} belongs to ${topic}, which Wörter has no topic for`)
    }
    const words = wordsOf.get(row.id) ?? { confused: [], right: [] }
    return {
      category: text(row.category),
      confusedWords: words.confused,
      correct: text(row.correct),
      correction: text(row.correction),
      englishMessage: text(row.message_en),
      germanMessage: text(row.message_de),
      importKey: String(row.id),
      learnerRelevant: row.learner_relevant === 1,
      link: httpsLink(row.url),
      relevance: known(grammarMistakeRelevances, row.relevance, 'relevance', row),
      rightWords: words.right,
      ruleId: text(row.rule_id),
      source: known(grammarMistakeSources, row.source, 'source', row),
      title: text(row.title),
      topic,
      wrong: text(row.wrong),
    }
  })
}

/**
 * The mistakes a bundle holds: all of them for all of Wörter; for a subset
 * (the seed fixture), those of its grammar topics and those whose words it
 * all holds (a confusable pair like *schon* and *schön*).
 */
export function selectGrammarMistakes(
  mistakes: readonly PreparedGrammarMistake[],
  { narrowed, topics, words }: { narrowed: boolean; topics: readonly { importKey: string }[]; words: readonly { importKey: string }[] },
): PreparedGrammarMistake[] {
  if (!narrowed) return [...mistakes]
  const topicKeys = new Set(topics.map((topic) => topic.importKey))
  const wordKeys = new Set(words.map((word) => word.importKey))
  return mistakes.filter((mistake) => {
    if (mistake.topic !== null && topicKeys.has(mistake.topic)) return true
    const mistakeWords = [...mistake.rightWords, ...mistake.confusedWords]
    return mistakeWords.length > 0 && mistakeWords.every((word) => wordKeys.has(word))
  })
}

type Data = Record<string, unknown>

function relationshipID(value: unknown): null | number {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return ((value as { id?: unknown }).id as number | undefined) ?? null
  return value as number
}

function relationshipIDs(value: unknown): (null | number)[] {
  return ((value as unknown[] | null | undefined) ?? []).map(relationshipID)
}

/** Words by stored id; a word the bundle doesn't hold (a subset's) is left out, as a phrase's are. */
function storedWords(importKeys: readonly string[], references: ImportReferences): number[] {
  return importKeys.flatMap((importKey) => {
    const id = references.words?.get(importKey)
    return id === undefined ? [] : [id]
  })
}

function importedMistakeFields(mistake: PreparedGrammarMistake, references: ImportReferences) {
  return {
    category: mistake.category,
    correct: mistake.correct,
    correction: mistake.correction,
    englishMessage: mistake.englishMessage,
    germanMessage: mistake.germanMessage,
    learnerRelevant: mistake.learnerRelevant,
    link: mistake.link,
    relevance: mistake.relevance,
    ruleId: mistake.ruleId,
    source: mistake.source,
    title: mistake.title,
    // A topic the bundle doesn't hold (a subset's) is left out, as a missing word is.
    topic: mistake.topic === null ? null : (references['grammar-topics']?.get(mistake.topic) ?? null),
    words: {
      confused: storedWords(mistake.confusedWords, references),
      right: storedWords(mistake.rightWords, references),
    },
    wrong: mistake.wrong,
  }
}

/**
 * Grammar mistakes take part in re-imports by Wörter's id. The topic and the
 * right and confused words are relationships, written (and fingerprinted) as
 * the stored ids the loads before gave them.
 */
export const importedGrammarMistakes: ImportedCollection<PreparedGrammarMistake> = {
  collection: 'grammar-mistakes',
  // Published as reviewed (ADR 0005).
  createData: (mistake, references) => ({
    ...importedMistakeFields(mistake, references),
    _status: 'published',
    importKey: mistake.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => {
    const words = (source.words as Data | null | undefined) ?? {}
    return {
      category: source.category ?? null,
      confusedWords: relationshipIDs(words.confused),
      correct: source.correct ?? null,
      correction: source.correction ?? null,
      englishMessage: source.englishMessage ?? null,
      germanMessage: source.germanMessage ?? null,
      learnerRelevant: source.learnerRelevant ?? null,
      link: source.link ?? null,
      relevance: source.relevance ?? null,
      rightWords: relationshipIDs(words.right),
      ruleId: source.ruleId ?? null,
      source: source.source ?? null,
      title: source.title ?? null,
      topic: relationshipID(source.topic),
      wrong: source.wrong ?? null,
    }
  },
  title: (doc) => String(doc.title ?? doc.wrong ?? ''),
  updateData: importedMistakeFields,
}
