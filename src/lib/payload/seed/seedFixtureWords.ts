import path from 'node:path'
import type { Payload } from 'payload'

import { readBundle } from '../../worter-import/bundle-files'
import { loadBundle } from '../../worter-import/load'
import { replaceSeedWords } from '../../worter-import/replace-seed-words'

/** The checked-in seed fixture: batch 1 of the pinned Wörter release. */
export const seedFixtureDirectory = path.resolve(
  import.meta.dirname,
  '../../worter-import/fixture',
)

export interface FixtureWordsSummary {
  created: number
  removedSeedWords: string[]
  untouched: number
}

/**
 * The seed's words: the seed fixture, loaded through the Wörter import's own
 * load, so development and CI never need the Wörter database.
 */
export async function seedFixtureWords(payload: Payload): Promise<FixtureWordsSummary> {
  const removedSeedWords = await replaceSeedWords(payload)
  const { importRun } = await loadBundle(payload, readBundle(seedFixtureDirectory))
  const words = importRun.counts?.find((count) => count.collection === 'words')

  return {
    created: words?.created ?? 0,
    removedSeedWords,
    untouched: words?.untouched ?? 0,
  }
}
