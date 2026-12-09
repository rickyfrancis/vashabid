import type { Field, FieldAccess, Validate } from 'payload'

/** Measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false
  if (typeof value === 'object') return (value as { id?: unknown }).id !== undefined
  return true
}

/**
 * An example belongs to a word or to a grammar topic (#31): exactly one of
 * the two. Checked on the save of either field, so the message shows on both.
 */
export const validateExampleOwner: Validate = (_value, { data, siblingData }) => {
  const doc = { ...(data as Record<string, unknown> | undefined), ...(siblingData as Record<string, unknown>) }
  const word = hasValue(doc.word)
  const grammarTopic = hasValue(doc.grammarTopic)
  if (word && grammarTopic) return 'An example belongs to a word or a grammar topic, not both.'
  if (!word && !grammarTopic) return 'An example belongs to a word or a grammar topic: pick one.'
  return true
}

/** The grammar topic a grammar example belongs to: the other owner an example can have. */
export const exampleGrammarTopicField: Field = {
  name: 'grammarTopic',
  type: 'relationship',
  admin: {
    description: 'The grammar topic the example shows, for a grammar topic’s own examples. An example has a word or a grammar topic.',
    width: '50%',
  },
  hasMany: false,
  index: true,
  label: 'Grammar topic',
  maxDepth: 0,
  relationTo: 'grammar-topics',
  validate: validateExampleOwner,
}

/**
 * The grammar topics found in the sentence ("grammar in this sentence"), in
 * learning order. Indexed, so a topic's sentences are one query (the grammar
 * path's ready topics, #39).
 */
export const exampleGrammarTopicsField: Field = {
  name: 'grammarTopics',
  type: 'relationship',
  admin: {
    description: 'The grammar topics the sentence uses, shown as “Grammar in this sentence”. A grammar topic’s own examples carry their topic.',
    width: '50%',
  },
  hasMany: true,
  index: true,
  label: 'Grammar topics in it',
  maxDepth: 1,
  relationTo: 'grammar-topics',
}

/** A grammar example's measured figure, in the i+1 scores group. */
export const allWordsMaxBatchField: Field = {
  name: 'allWordsMaxBatch',
  type: 'number',
  access: { create: writtenByWorterImport, update: writtenByWorterImport },
  admin: {
    description:
      'The highest batch of all the sentence’s words: from this batch on, a learner knows every word. Measured by Wörter for grammar examples.',
    readOnly: true,
  },
  label: 'All words’ highest batch',
}
