import type { PreparedExample } from './examples'
import type { ImportReferences } from './imported-collection'

type Data = Record<string, unknown>

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : (value ?? null)
}

function topicID(example: PreparedExample, topic: string, references: ImportReferences): number {
  const id = references['grammar-topics']?.get(topic)
  if (id === undefined) {
    throw new Error(`Example ${example.importKey} needs the grammar topic ${topic}, which is not loaded`)
  }
  return id
}

/**
 * An example's grammar fields as the import writes them (#31): the grammar
 * topic that owns a grammar example and the grammar topics found in any
 * example, as the stored ids of the topics loaded before; a grammar
 * example's highest batch of all its words. A topic the load has not
 * stored stops the load.
 */
export function importedExampleGrammar(example: PreparedExample, references: ImportReferences) {
  return {
    grammarTopic: example.grammarTopic === null ? null : topicID(example, example.grammarTopic, references),
    grammarTopics: example.grammarTopics.map((topic) => topicID(example, topic, references)),
  }
}

/** The grammar fields of a stored document (or the import's data) as plain values, for the fingerprint. */
export function exampleGrammarValues(source: Data) {
  const topics = (source.grammarTopics as unknown[] | null | undefined) ?? []
  return {
    grammarTopic: relationshipID(source.grammarTopic),
    grammarTopics: topics.map(relationshipID),
  }
}
