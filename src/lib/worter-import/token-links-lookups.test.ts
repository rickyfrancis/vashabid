// @vitest-environment node
import type { PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { storedFormLookup } from '../../../collections/hooks/token-links'
import { createInMemoryFind } from '@/features/search/test-support/in-memory-find'
import { linkSentence } from '@/features/token-links'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { seedFixtureDirectory } from '../payload/seed/seedFixtureWords'
import { readBundle } from './bundle-files'
import { loadBundle } from './load'
import { preparedFormLookup } from './token-links'

describe('the two form lookups', { timeout: 30_000 }, () => {
  test("link every sentence of the seed fixture the same way: Wörter's tables in prepare, the stored words on save", async () => {
    const bundle = readBundle(seedFixtureDirectory)
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })
    await loadBundle(fake.payload, bundle, { now: () => new Date('2026-12-09T10:00:00.000Z') })
    const storedWords = fake.docs('words')
    const importKeyOf = new Map(storedWords.map((word) => [word.id, word.importKey as string]))
    const find = createInMemoryFind({ words: storedWords as never[] })
    const req = {
      context: {},
      payload: { find: (options: Record<string, unknown>) => find('words', options) },
    } as unknown as PayloadRequest
    // Prepare's lookup over the same words the stored lookup can find.
    const prepared = preparedFormLookup(bundle.collections.words)

    const differences: string[] = []
    let linkedTokens = 0
    for (const { germanSentence } of bundle.collections.examples) {
      const fromWorter = linkSentence(germanSentence, prepared).map((token) => token.word?.ref ?? null)
      const fromStored = linkSentence(germanSentence, await storedFormLookup(req, germanSentence)).map((token) =>
        token.word ? (importKeyOf.get(token.word.ref) ?? null) : null,
      )
      linkedTokens += fromWorter.filter(Boolean).length
      if (JSON.stringify(fromWorter) !== JSON.stringify(fromStored)) {
        differences.push(`${germanSentence}: ${JSON.stringify(fromWorter)} ≠ ${JSON.stringify(fromStored)}`)
      }
    }

    expect(bundle.collections.examples.length).toBeGreaterThan(1000)
    expect(linkedTokens).toBeGreaterThan(5000)
    expect(differences).toEqual([])
  })
})
