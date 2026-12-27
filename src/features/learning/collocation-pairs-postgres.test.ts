// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { CollocationPairsPort } from './collocation-cards'

/**
 * #25's word pairs as collocation cards read them (#88), on a real
 * Postgres: strong collocations whose partner is a list word, and fixed
 * prepositions with the preposition's list word, both words published and
 * active and among the words asked for. Runs where a database server is
 * configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('collocation pairs (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let pairs: CollocationPairsPort
  const id: Record<string, number> = {}

  async function word(lemma: string, wordType: string, data: Record<string, unknown> = {}) {
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        importKey: `${lemma}|${wordType}`,
        lemma,
        slug: `${lemma.toLowerCase()}-${wordType}`,
        wordType,
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[lemma] = doc.id
  }

  const collocation = (partner: string, partnerWordType: string, pattern: string, extra: Record<string, unknown> = {}) => ({
    example: { englishTranslation: null, germanSentence: null },
    partner,
    partnerWord: `${partner}|${partnerWordType}`,
    partnerWordType,
    pattern,
    ...extra,
  })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('pairs88'))
    const { PayloadCollocationPairs } = await import('./collocation-repository')
    pairs = new PayloadCollocationPairs(async () => payload)

    await word('Angst', 'noun')
    await word('vor', 'preposition')
    await word('Zeit', 'noun')
    await word('Ding', 'noun', { lifecycleStatus: 'archived' })
    await word('haben', 'verb', {
      collocations: [
        collocation('Angst', 'noun', 'verb-object', {
          example: { englishTranslation: 'I am afraid.', germanSentence: 'Ich habe Angst.', words: ['ich|pronoun', 'haben|verb', 'Angst|noun'] },
          measures: { count: 1687, score: 5052.2 },
        }),
        collocation('Zeit', 'noun', 'verb-object', { measures: { count: 40, score: 3 }, weak: true }),
        collocation('Ding', 'noun', 'verb-object', { measures: { count: 30 } }),
        collocation('Unsinn', 'noun', 'verb-object', { measures: { count: 20 } }),
      ],
    })
    // All weak, and well above the bar the word page shows such ones from (#230): still no pair.
    await word('dauern', 'verb', {
      collocations: [collocation('Zeit', 'noun', 'verb-object', { measures: { count: 40, score: 55 }, weak: true })],
    })
    await payload.update({
      collection: 'words',
      data: {
        fixedPrepositions: [
          {
            confidence: 'dictionary',
            display: 'die Angst vor + Dat',
            example: { englishTranslation: null, germanSentence: null },
            grammaticalCase: 'dative',
            measures: { count: 120 },
            preposition: 'vor',
          },
        ],
      } as never,
      id: id.Angst,
      overrideAccess: true,
    })
  }, 120_000)

  afterAll(async () => {
    await close?.()
  })

  test("reads the strong pairs among the words asked for: collocations with a list partner, fixed prepositions", async () => {
    const found = await pairs.findPairs([id.Angst, id.haben, id.vor, id.Zeit, id.Ding, id.dauern])

    expect(found).toHaveLength(2)
    expect(found).toContainEqual({
      count: 1687,
      // With the list words the import linked in it, for "hide vulgar and offensive words".
      example: { english: 'I am afraid.', german: 'Ich habe Angst.', words: ['ich|pronoun', 'haben|verb', 'Angst|noun'] },
      grammaticalCase: null,
      kind: 'collocation',
      partnerId: id.Angst,
      partnerWordType: 'noun',
      pattern: 'verb-object',
      phrase: null,
      score: 5052.2,
      wordId: id.haben,
      wordType: 'verb',
    })
    expect(found).toContainEqual({
      count: 120,
      example: null,
      grammaticalCase: 'dative',
      kind: 'fixed-preposition',
      partnerId: id.vor,
      partnerWordType: 'preposition',
      pattern: null,
      phrase: 'die Angst vor + Dat',
      score: null,
      wordId: id.Angst,
      wordType: 'noun',
    })
  })

  test('a collocation whose case is only in its fixed case keeps it, as on the word page', async () => {
    await word('auf', 'preposition')
    await word('warten', 'verb', {
      collocations: [
        collocation('auf', 'preposition', 'verb-preposition', { fixedCase: 'accusative', grammaticalCase: null, measures: { count: 300 } }),
      ],
    })

    expect(await pairs.findPairs([id.warten, id.auf])).toEqual([
      expect.objectContaining({ grammaticalCase: 'accusative', kind: 'collocation', partnerId: id.auf, wordId: id.warten }),
    ])
  })

  test('a pair needs both words among those asked for', async () => {
    expect(await pairs.findPairs([id.haben, id.vor])).toEqual([])
    expect(await pairs.findPairs([])).toEqual([])
  })
})
