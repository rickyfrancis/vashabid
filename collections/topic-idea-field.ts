import type { Condition, Field } from 'payload'

import { topicIdeaMaxLength } from '../src/lib/exam-import/schema'

/** Where the idea for a topic came from (#282): the same field in exam tasks and study letters. */
export const topicIdeaField = (admin: { condition?: Condition } = {}): Field => ({
  name: 'topicIdea',
  type: 'text',
  admin: { ...admin, description: 'Where the idea for the topic came from: a short name, shown to learners. The text is always our own. Empty shows nothing.' },
  label: 'Topic idea',
  maxLength: topicIdeaMaxLength,
})
