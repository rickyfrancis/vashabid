import type { Payload } from 'payload'

import { grammarTopicLinkSeeds, type GrammarTopicLinkSeed } from './data/grammarTopics'
import type { WordLinkingSeedSummary } from './types'
import { keptWordIDs } from './word-links'

function ids(values: unknown): number[] {
  return ((values as unknown[] | null | undefined) ?? []).map((value) =>
    typeof value === 'object' && value !== null ? (value as { id: number }).id : (value as number),
  )
}

async function idsBySlug(
  payload: Payload,
  collection: 'topic-tags' | 'words',
  slugs: readonly string[],
): Promise<Map<string, number>> {
  const result = await payload.find({
    collection,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { slug: { in: [...slugs] } },
  })
  return new Map((result.docs as { id: number; slug: string }[]).map((doc) => [doc.slug, doc.id]))
}

/**
 * Links the imported grammar topics to the seed's words and topic tags. Only
 * fields Vashabid adds (not imported, so a topic stays unedited); a topic the
 * fixture does not have is skipped; a topic whose links already match is not
 * written.
 */
export async function seedGrammarTopicLinks(
  payload: Payload,
  seeds: readonly GrammarTopicLinkSeed[] = grammarTopicLinkSeeds,
): Promise<WordLinkingSeedSummary> {
  const tagIDs = await idsBySlug(payload, 'topic-tags', [...new Set(seeds.flatMap((seed) => seed.topicSlugs))])
  const wordIDs = await idsBySlug(payload, 'words', [...new Set(seeds.flatMap((seed) => seed.wordSlugs))])
  const topics = await payload.find({
    collection: 'grammar-topics',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { importKey: { in: seeds.map((seed) => seed.topic) } },
  })
  const summary: WordLinkingSeedSummary = { created: 0, droppedWordLinks: [], unchanged: 0, updated: 0 }

  for (const seed of seeds) {
    const topic = (topics.docs as unknown as Record<string, unknown>[]).find((doc) => doc.importKey === seed.topic)
    if (!topic) continue
    const topicTags = seed.topicSlugs.map((slug) => {
      const id = tagIDs.get(slug)
      if (id === undefined) throw new Error(`Missing topic tag seed for grammar topic ${seed.topic}: ${slug}`)
      return id
    })
    const relatedWords = keptWordIDs(seed.topic, seed.wordSlugs, wordIDs, summary)
    if (ids(topic.topicTags).join() === topicTags.join() && ids(topic.relatedWords).join() === relatedWords.join()) {
      summary.unchanged += 1
      continue
    }
    await payload.update({
      collection: 'grammar-topics',
      data: { relatedWords, topicTags },
      depth: 0,
      draft: false,
      id: topic.id as number,
      overrideAccess: true,
    })
    summary.updated += 1
  }
  return summary
}
