import type { Example } from '@payload-types'

import { cleanText } from '@/lib/content'

/** A grammar topic found in an example: a link to the topic's page ("Grammar in this sentence"). */
export interface ExampleGrammarTopicViewModel {
  slug: string
  title: string
}

/**
 * The grammar topics in an example, in their stored (learning) order. A topic
 * the reader may not see comes back from the repository as a bare id (a
 * draft or archived topic) and is left out, as is one without a slug.
 */
export function toExampleGrammarTopics(example: Pick<Example, 'grammarTopics'>): ExampleGrammarTopicViewModel[] {
  return (example.grammarTopics ?? []).flatMap((topic) => {
    if (typeof topic === 'number') return []
    const slug = cleanText(topic.slug)
    const title = cleanText(topic.englishTitle) ?? cleanText(topic.name)
    return slug && title ? [{ slug, title }] : []
  })
}
