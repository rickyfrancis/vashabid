import path from 'node:path'
import type { Payload } from 'payload'

import { readBundle } from '../../worter-import/bundle-files'
import { loadReplacingSeedContent } from '../../worter-import/seed-replacement'

/**
 * The checked-in seed fixture: batch 1 of the pinned Wörter release and a few
 * grammar topics (A1 and relative clauses, with their prerequisites).
 */
export const seedFixtureDirectory = path.resolve(
  import.meta.dirname,
  '../../worter-import/fixture',
)

export interface FixtureWordsSummary {
  created: number
  grammarTopics: { created: number; untouched: number }
  removedSeedWords: string[]
  untouched: number
  /** What did not come in cleanly (explanations, seed scenario links). */
  warnings: string[]
}

/**
 * The seed's words and grammar topics: the seed fixture, loaded through the
 * Wörter import's own load, so development and CI never need the Wörter
 * database. Old seed content is replaced as in a real import.
 */
export async function seedFixtureWords(payload: Payload): Promise<FixtureWordsSummary> {
  const { importRun, removedSeedWords } = await loadReplacingSeedContent(
    payload,
    readBundle(seedFixtureDirectory),
  )
  const counts = (collection: string) =>
    importRun.counts?.find((count) => count.collection === collection)
  const words = counts('words')
  const grammarTopics = counts('grammar-topics')

  return {
    created: words?.created ?? 0,
    grammarTopics: {
      created: grammarTopics?.created ?? 0,
      untouched: grammarTopics?.untouched ?? 0,
    },
    removedSeedWords,
    untouched: words?.untouched ?? 0,
    warnings: (importRun.warnings ?? []).map((warning) => `${warning.title}: ${warning.message}`),
  }
}
