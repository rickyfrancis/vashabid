import type { Payload } from 'payload'

import { loadExampleCatalogue } from '../../lid-import/load'
import { SEED_EXAMPLE_FLAG } from './seedExamWordList'

export type ExampleCatalogueSeed = { created: number; skipped: 'not-asked' | 'real-catalogue' | false }

/**
 * The small invented example of the question catalogue "Leben in Deutschland" (#152), through its import, only where the
 * invented examples are asked for (the flag of the exam word list): the live site is seeded too, and must not offer
 * learners invented questions as the catalogue. Not where a real catalogue was imported either.
 */
export async function seedLidCatalogue(payload: Payload, env: Record<string, string | undefined> = process.env): Promise<ExampleCatalogueSeed> {
  if (env[SEED_EXAMPLE_FLAG] !== 'true') return { created: 0, skipped: 'not-asked' }
  const loaded = await loadExampleCatalogue(payload)
  return loaded ? { created: loaded.counts.created, skipped: false } : { created: 0, skipped: 'real-catalogue' }
}
