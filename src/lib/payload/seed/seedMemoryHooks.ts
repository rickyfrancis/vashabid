import type { Payload } from 'payload'

import { memoryHookSeeds, type MemoryHookSeed } from './data/memory-hooks'
import type { WordLinkingSeedSummary } from './types'

/**
 * Publishes the example memory hooks (#86) on their words. A word that has a
 * hook keeps it as it is, so a second run never undoes an editor's work.
 */
export async function seedMemoryHooks(
  payload: Payload,
  seeds: readonly MemoryHookSeed[] = memoryHookSeeds,
): Promise<WordLinkingSeedSummary> {
  const summary: WordLinkingSeedSummary = { created: 0, droppedWordLinks: [], unchanged: 0, updated: 0 }
  const words = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { slug: { in: seeds.map(({ word }) => word) } },
  })
  const wordIds = new Map(words.docs.map(({ id, slug }) => [slug, id]))
  const hooks = await payload.find({
    collection: 'memory-hooks',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { word: { in: [...wordIds.values()] } },
  })
  const hooked = new Set(hooks.docs.map(({ word }) => (typeof word === 'object' ? word.id : word)))

  for (const { bangla, english, word } of seeds) {
    const wordId = wordIds.get(word)
    if (wordId === undefined) {
      summary.droppedWordLinks.push({ seed: english.keyword, word })
      continue
    }
    if (hooked.has(wordId)) {
      summary.unchanged += 1
      continue
    }
    await payload.create({
      collection: 'memory-hooks',
      data: {
        _status: 'published',
        ...(bangla ? { bangla: { keyword: bangla.keyword, scene: bangla.scene } } : {}),
        english,
        review: { banglaReviewed: bangla?.reviewed ?? false, englishReviewed: true },
        word: wordId,
      },
      draft: false,
      overrideAccess: true,
    })
    summary.created += 1
  }
  return summary
}
