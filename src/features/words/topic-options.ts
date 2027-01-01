import type { TopicTag } from '@payload-types'

import type { WordBrowseTopicViewModel } from './types'

export function toTopicOption(topic: TopicTag): WordBrowseTopicViewModel | null {
  const name = topic.name.trim()
  const slug = topic.slug.trim()
  return name && slug ? { name, slug } : null
}

/** The topics among the published ones that a word or a meaning is tagged with, in the topics' order. */
export function toTopicOptions(
  tags: null | readonly (number | TopicTag)[] | undefined,
  publishedTopics: readonly TopicTag[],
): WordBrowseTopicViewModel[] {
  const ids = new Set((tags ?? []).map((tag) => (typeof tag === 'number' ? tag : tag.id)))
  return publishedTopics
    .filter((topic) => ids.has(topic.id))
    .map(toTopicOption)
    .filter((topic) => topic !== null)
}
