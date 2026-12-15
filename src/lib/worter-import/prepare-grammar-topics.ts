import type { DatabaseSync } from 'node:sqlite'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import { convertExplanation } from './grammar-explanations'
import type { GrammarTopicLink, PreparedGrammarTopic } from './grammar-topics'
import { readExplanationCredit, type PreparedExplanationCredit } from './source-credits'
import { sourceTextReader } from './source-texts'

interface GrammarTopicRow {
  category: null | string
  cefr: string
  first_batch: null | number
  id: string
  links: null | string
  requires: string
  rule: null | string
  sort: number
  summary: null | string
  tatoeba_share: null | number
  title: string
  title_de: null | string
}

function text(value: null | string): null | string {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function toCefrLevel(row: GrammarTopicRow): CefrLevel {
  if (!(cefrLevels as readonly string[]).includes(row.cefr)) {
    throw new Error(`Unknown CEFR level "${row.cefr}" for grammar topic ${row.id}`)
  }
  return row.cefr as CefrLevel
}

function toPrerequisites(row: GrammarTopicRow): string[] {
  const parsed: unknown = JSON.parse(row.requires)
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
    throw new Error(`Prerequisites of grammar topic ${row.id} are not a list of topic ids`)
  }
  return [...new Set(parsed as string[])]
}

/** Title and link of each outside link; Wörter's source name is left out. */
function toLinks(row: GrammarTopicRow): GrammarTopicLink[] {
  if (!row.links?.trim()) return []
  const parsed: unknown = JSON.parse(row.links)
  if (!Array.isArray(parsed)) {
    throw new Error(`Links of grammar topic ${row.id} are not a list`)
  }
  return parsed.map((link: { title?: unknown; url?: unknown }) => {
    if (typeof link.url !== 'string' || !link.url.trim()) {
      throw new Error(`A link of grammar topic ${row.id} has no URL`)
    }
    const url = link.url.trim()
    return { title: typeof link.title === 'string' && link.title.trim() ? link.title.trim() : url, url }
  })
}

interface ExplanationRow {
  license: null | string
  sort: number
  text_md: string
  title: null | string
  topic_id: string
  url: null | string
}

interface TopicExplanations {
  credits: (null | PreparedExplanationCredit)[]
  explanations: PreparedGrammarTopic['explanations']
  warnings: string[]
}

/**
 * Each topic's explanations as rich text, in their order, with what did not
 * convert cleanly and the credit of each one's outside source (#97).
 */
function readExplanations(database: DatabaseSync): Map<string, TopicExplanations> {
  const readText = sourceTextReader(database)
  const rows = database
    .prepare(`SELECT topic_id, sort, title, url, license, text_md FROM grammar_explanations ORDER BY topic_id, sort`)
    .all() as unknown as ExplanationRow[]
  const byTopic = new Map<string, TopicExplanations>()
  for (const row of rows) {
    const entry = byTopic.get(row.topic_id) ?? { credits: [], explanations: [], warnings: [] }
    const { explanation, problems } = convertExplanation(row.text_md)
    const position = entry.explanations.length + 1
    entry.explanations.push(explanation)
    entry.credits.push(readExplanationCredit(row, readText))
    entry.warnings.push(...problems.map((problem) => `Explanation ${position}: ${problem}`))
    byTopic.set(row.topic_id, entry)
  }
  return byTopic
}

/**
 * Learning order, except that every topic comes after the topics it builds
 * on, so the load can link a topic's prerequisites when it creates it (one
 * write per topic). A prerequisite Wörter has no topic for, or topics that
 * need each other, stop prepare.
 */
export function prerequisitesFirst(topics: PreparedGrammarTopic[]): PreparedGrammarTopic[] {
  const byKey = new Map(topics.map((topic) => [topic.importKey, topic]))
  const placed = new Set<string>()
  const visiting = new Set<string>()
  const ordered: PreparedGrammarTopic[] = []

  const place = (topic: PreparedGrammarTopic, path: string[]): void => {
    if (placed.has(topic.importKey)) return
    if (visiting.has(topic.importKey)) {
      throw new Error(`Grammar topic prerequisites form a cycle: ${[...path, topic.importKey].join(' → ')}`)
    }
    visiting.add(topic.importKey)
    for (const key of topic.prerequisites) {
      const prerequisite = byKey.get(key)
      if (!prerequisite) {
        throw new Error(`Grammar topic ${topic.importKey} needs ${key}, which Wörter has no topic for`)
      }
      place(prerequisite, [...path, topic.importKey])
    }
    visiting.delete(topic.importKey)
    placed.add(topic.importKey)
    ordered.push(topic)
  }

  for (const topic of topics) place(topic, [])
  return ordered
}

/** Wörter's grammar topics, in learning order (prerequisites first). */
export function readGrammarTopics(database: DatabaseSync): PreparedGrammarTopic[] {
  const rows = database
    .prepare(
      `SELECT id, sort, cefr, category, title, title_de, summary, rule, tatoeba_share, first_batch, links, requires
       FROM grammar_topics ORDER BY sort, id`,
    )
    .all() as unknown as GrammarTopicRow[]
  const explanations = readExplanations(database)

  return prerequisitesFirst(rows.map((row) => {
    const englishTitle = row.title.trim()
    const converted = explanations.get(row.id)
    return {
      category: text(row.category),
      cefrLevel: toCefrLevel(row),
      conversionWarnings: converted?.warnings ?? [],
      englishTitle,
      explanationCredits: converted?.credits ?? [],
      explanations: converted?.explanations ?? [],
      firstBatch: row.first_batch,
      importKey: row.id,
      links: toLinks(row),
      name: text(row.title_de) ?? englishTitle,
      order: row.sort,
      prerequisites: toPrerequisites(row),
      rule: text(row.rule),
      sentenceShare: row.tatoeba_share,
      slug: row.id,
      summary: text(row.summary),
    }
  }))
}

/** The seed fixture's grammar topics: some levels plus named topics. */
export interface GrammarSubset {
  cefrLevels: readonly CefrLevel[]
  /** Topics added by Wörter topic id. */
  extraTopics: readonly string[]
}

/**
 * The chosen topics and every prerequisite they need, so each kept topic
 * links all its prerequisites. Keeps the prerequisites-first order.
 */
export function selectGrammarSubset(
  topics: PreparedGrammarTopic[],
  { cefrLevels: levels, extraTopics }: GrammarSubset,
): PreparedGrammarTopic[] {
  const byKey = new Map(topics.map((topic) => [topic.importKey, topic]))
  for (const key of extraTopics) {
    if (!byKey.has(key)) throw new Error(`Extra grammar topic ${key} is not in the Wörter database`)
  }
  const kept = new Set<string>()
  const keep = (key: string): void => {
    if (kept.has(key)) return
    kept.add(key)
    for (const prerequisite of byKey.get(key)?.prerequisites ?? []) keep(prerequisite)
  }
  for (const topic of topics) if (levels.includes(topic.cefrLevel)) keep(topic.importKey)
  for (const key of extraTopics) keep(key)
  return topics.filter((topic) => kept.has(topic.importKey))
}
