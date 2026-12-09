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

  test('link a particle after a clause boundary to the second verb, both ways (Er geht und fängt an)', async () => {
    const bundle = readBundle(seedFixtureDirectory)
    const anfangen = bundle.collections.words.find((word) => word.lemma === 'anfangen')
    if (!anfangen?.verb) throw new Error('The fixture has anfangen')
    // A verb whose split form *geht … an* the particle search could reach past *und*.
    const angehen = {
      ...anfangen,
      formsSeen: [],
      headword: 'angehen',
      importKey: 'angehen|verb',
      lemma: 'angehen',
      rank: 1990,
      slug: 'angehen',
      verb: {
        ...anfangen.verb,
        conjugation: [{ form: 'geht an', person: 'third-singular' as const, tense: 'present' as const }],
        partizip2: 'angegangen',
        praeteritum: 'ging an',
        present3sg: 'geht an',
      },
    }
    const words = [...bundle.collections.words, angehen]
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })
    await loadBundle(fake.payload, { ...bundle, collections: { ...bundle.collections, examples: [], words } })
    const importKeyOf = new Map(fake.docs('words').map((word) => [word.id, word.importKey as string]))
    const find = createInMemoryFind({ words: fake.docs('words') as never[] })
    const req = {
      context: {},
      payload: { find: (options: Record<string, unknown>) => find('words', options) },
    } as unknown as PayloadRequest
    const prepared = preparedFormLookup(words)

    for (const sentence of ['Er geht und fängt an.', 'Er geht heute oder fängt morgen an.', 'Er geht, er fängt an.']) {
      const fromWorter = linkSentence(sentence, prepared).map((token) => token.word?.ref ?? null)
      const fromStored = linkSentence(sentence, await storedFormLookup(req, sentence)).map((token) =>
        token.word ? (importKeyOf.get(token.word.ref) ?? null) : null,
      )
      expect(fromStored).toEqual(fromWorter)
      expect(fromWorter.filter((ref) => ref?.endsWith('|verb'))).toEqual(['gehen|verb', 'anfangen|verb', 'anfangen|verb'])
    }
  })
})
