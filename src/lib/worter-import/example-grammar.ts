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
 * stored stops the load. A bundle prepared before #31 has no grammar
 * fields: its examples have none.
 */
export function importedExampleGrammar(example: PreparedExample, references: ImportReferences) {
  const { grammarTopic = null, grammarTopics = [] } = example
  return {
    grammarTopic: grammarTopic === null ? null : topicID(example, grammarTopic, references),
    grammarTopics: grammarTopics.map((topic) => topicID(example, topic, references)),
  }
}

/**
 * A subset's examples (the seed fixture, #42) carry every grammar topic Wörter
 * finds in them, as the full import does; the topics the database does not
 * hold are left out here, so a subset loads on its own, and over a full
 * import its examples keep the labels the full import gave them.
 */
export function withStoredGrammarTopics(
  examples: readonly PreparedExample[],
  references: ImportReferences,
): PreparedExample[] {
  const stored = references['grammar-topics'] ?? new Map<string, number>()
  return examples.map((example) =>
    example.grammarTopics?.some((topic) => !stored.has(topic))
      ? { ...example, grammarTopics: example.grammarTopics.filter((topic) => stored.has(topic)) }
      : example,
  )
}

/** The grammar fields of a stored document (or the import's data) as plain values, for the fingerprint. */
export function exampleGrammarValues(source: Data) {
  const topics = (source.grammarTopics as unknown[] | null | undefined) ?? []
  return {
    grammarTopic: relationshipID(source.grammarTopic),
    grammarTopics: topics.map(relationshipID),
  }
}
