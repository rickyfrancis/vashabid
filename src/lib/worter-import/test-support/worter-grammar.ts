import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's grammar tables, copied from the Wörter snapshot's schema
 * (`sqlite3 worter.db '.schema grammar_topics'`), so prepare is tested
 * against the real column shapes. `createWorterDatabase` creates them empty.
 */
export const GRAMMAR_TABLES = [
  `CREATE TABLE grammar_topics (
  id TEXT PRIMARY KEY, sort INTEGER NOT NULL, cefr TEXT NOT NULL, category TEXT, title TEXT NOT NULL, title_de TEXT,
  summary TEXT, rule TEXT, tatoeba_share REAL, first_batch INTEGER, links TEXT, requires TEXT NOT NULL
)`,
  `CREATE TABLE grammar_explanations (
  topic_id TEXT NOT NULL REFERENCES grammar_topics(id), sort INTEGER NOT NULL, source TEXT NOT NULL,
  title TEXT, url TEXT, license TEXT, text_md TEXT NOT NULL
)`,
] as const

export interface WorterGrammarTopicRow {
  category?: null | string
  cefr: string
  first_batch?: null | number
  id: string
  links?: null | string
  /** A JSON list of topic ids. */
  requires?: string
  rule?: null | string
  sort: number
  summary?: null | string
  tatoeba_share?: null | number
  title: string
  title_de?: null | string
}

export interface WorterGrammarExplanationRow {
  license?: null | string
  sort: number
  source?: string
  text_md: string
  title?: null | string
  topic_id: string
  url?: null | string
}

/** Adds grammar topics and their explanations to a tiny Wörter database. */
export function insertGrammar(
  databasePath: string,
  topics: readonly WorterGrammarTopicRow[],
  explanations: readonly WorterGrammarExplanationRow[] = [],
): void {
  const database = new DatabaseSync(databasePath)
  const insertTopic = database.prepare(
    `INSERT INTO grammar_topics (id, sort, cefr, category, title, title_de, summary, rule, tatoeba_share, first_batch, links, requires)
     VALUES (:id, :sort, :cefr, :category, :title, :title_de, :summary, :rule, :tatoeba_share, :first_batch, :links, :requires)`,
  )
  for (const topic of topics) {
    insertTopic.run({
      category: topic.category ?? null,
      cefr: topic.cefr,
      first_batch: topic.first_batch ?? null,
      id: topic.id,
      links: topic.links ?? '[]',
      requires: topic.requires ?? '[]',
      rule: topic.rule ?? null,
      sort: topic.sort,
      summary: topic.summary ?? null,
      tatoeba_share: topic.tatoeba_share ?? null,
      title: topic.title,
      title_de: topic.title_de ?? null,
    })
  }
  const insertExplanation = database.prepare(
    `INSERT INTO grammar_explanations (topic_id, sort, source, title, url, license, text_md)
     VALUES (:topic_id, :sort, :source, :title, :url, :license, :text_md)`,
  )
  for (const explanation of explanations) {
    insertExplanation.run({
      license: explanation.license ?? 'CC BY 4.0',
      sort: explanation.sort,
      source: explanation.source ?? 'boise',
      text_md: explanation.text_md,
      title: explanation.title ?? 'Der Akkusativ – The accusative case',
      topic_id: explanation.topic_id,
      url: explanation.url === undefined ? 'https://boisestate.pressbooks.pub/chapter/83/' : explanation.url,
    })
  }
  database.close()
}
