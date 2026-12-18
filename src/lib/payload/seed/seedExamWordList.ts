import type { Payload } from 'payload'

import { exampleListFile, readExamWordList } from '../../exam-word-list/list-file'
import { loadExampleList } from '../../exam-word-list/load'

/** Set to `true` where the seed should bring the invented example list: development, CI and the local gate. */
export const SEED_EXAMPLE_FLAG = 'SEED_EXAMPLE_EXAM_WORD_LIST'

export type ExampleListSeed = { created: number; skipped: 'not-asked' | 'real-list' | false }

/**
 * The small invented example of the exam word list, through its import, only where asked to: the live site is seeded
 * too, and must not show learners an invented list. Not where a real list was imported either: that import has retired
 * the example, and a later seed must not bring it back among the real entries.
 */
export async function seedExamWordList(payload: Payload, env: Record<string, string | undefined> = process.env): Promise<ExampleListSeed> {
  if (env[SEED_EXAMPLE_FLAG] !== 'true') return { created: 0, skipped: 'not-asked' }
  const loaded = await loadExampleList(payload, readExamWordList(exampleListFile))
  return loaded ? { created: loaded.counts.created, skipped: false } : { created: 0, skipped: 'real-list' }
}
