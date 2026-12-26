// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { MeaningCandidateRepository } from './candidates-repository'

/**
 * The words a meaning question may take wrong options from (#224), on a real
 * Postgres. Runs where a database server is configured (CI has one; locally
 * `.env.local`).
 */
describe.skipIf(!process.env.DATABASE_URL)('meaning candidates (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let repository: MeaningCandidateRepository

  async function word(lemma: string, rank: null | number, data: Record<string, unknown> = {}) {
    await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: `${lemma} one` }, { meaning: `${lemma} two` }] },
        headword: lemma,
        lemma,
        rank,
        slug: lemma,
        wordType: 'noun',
        ...data,
      } as never,
      overrideAccess: true,
    })
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('quiz224'))
    const { MeaningCandidateRepository } = await import('./candidates-repository')
    repository = new MeaningCandidateRepository(async () => payload)

    await word('self', 100)
    await word('near', 101, {
      synonyms: [
        { kind: 'synonym', term: 'Nachbar' },
        { kind: 'antonym', term: 'fern' },
      ],
      topSynonyms: [{ kind: 'synonym', linkedWord: 'nah|adjective', term: 'bei' }],
      usageLabels: ['vulgar'],
    })
    await word('far', 9000, {
      meanings: [{ englishTerms: [{ term: 'x' }], meaningId: 'm1', usageLabels: ['offensive'] }],
    })
    for (let index = 0; index < 20; index++) await word(`above${index}`, 110 + index)
    for (let index = 0; index < 20; index++) await word(`below${index}`, 90 - index)
    await word('verb', 100, { wordType: 'verb' })
    await word('draft', 100, { _status: 'draft' })
    await word('archived', 100, { lifecycleStatus: 'archived' })
    await word('unranked', null)
  }, 120_000)

  afterAll(async () => {
    await close()
  })

  test('reads the published, active words of the same type nearest in rank, on both sides', async () => {
    const found = await repository.findNear({ rank: 100, slug: 'self', wordType: 'noun' })
    const slugs = found.map((candidate) => candidate.slug)

    expect(slugs.sort()).toEqual(
      [
        'near',
        ...Array.from({ length: 14 }, (_, index) => `above${index}`),
        ...Array.from({ length: 15 }, (_, index) => `below${index}`),
      ].sort(),
    )
  })

  test('reads of each only what the question compares: its English, synonyms, rank and labels', async () => {
    const found = await repository.findNear({ rank: 101, slug: 'self', wordType: 'noun' })

    expect(found.find((candidate) => candidate.slug === 'near')).toEqual({
      english: ['near one', 'near two'],
      lemma: 'near',
      meanings: [],
      rank: 101,
      slug: 'near',
      synonyms: ['Nachbar', 'bei', 'nah'],
      usageLabels: ['vulgar'],
    })
  })

  test("reads a meaning's labels and terms, and fills up from one side for a word at the end of the ranks", async () => {
    const found = await repository.findNear({ rank: 8000, slug: 'self', wordType: 'noun' })

    expect(found.find((candidate) => candidate.slug === 'far')?.meanings).toEqual([
      { englishTerms: [expect.objectContaining({ term: 'x' })], usageLabels: ['offensive'] },
    ])
    expect(found).toHaveLength(16)
  })
})
