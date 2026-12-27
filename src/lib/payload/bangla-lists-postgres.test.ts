// @vitest-environment node
import type { CollectionSlug, Payload, Where } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * The admin lists filtered by Bangla status, together with the batch, as the
 * list view asks (#43): latest versions, filtered and sorted. Runs where a
 * database server is configured.
 */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>

describe.skipIf(!url)('admin lists by Bangla status and batch (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let admin: never

  const list = async (collection: CollectionSlug, where: Where, sort: string) => {
    const { docs } = await payload.find({ collection, depth: 0, draft: true, overrideAccess: false, sort, user: admin, where })
    return docs as unknown as Data[]
  }

  const word = async (lemma: string, batch: number, rank: number, bangla?: string) =>
    (
      await payload.create({
        collection: 'words',
        data: {
          _status: 'published',
          batch,
          bangla: bangla ? { meanings: [{ meaning: bangla }] } : {},
          cefrLevel: 'A1',
          english: { meanings: [{ meaning: lemma }] },
          headword: lemma,
          lemma,
          lifecycleStatus: 'active',
          rank,
          wordType: 'adjective',
        } as never,
        overrideAccess: true,
      })
    ).id as number

  const example = async (word: number, sentence: string, translation?: string) =>
    payload.create({
      collection: 'examples',
      data: {
        _status: 'published',
        bangla: { translation },
        english: { translation: sentence },
        germanSentence: sentence,
        kind: 'learner-sentence',
        word,
      } as never,
      overrideAccess: true,
    })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('bangla_lists'))
    const password = 'a-long-enough-password'
    await payload.create({
      collection: 'users',
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { accountStatus: 'active', displayName: 'Admin', email: 'admin@example.com', password, role: 'admin', supportMode: 'en', uiLocale: 'en', startPage: 'home' },
      overrideAccess: true,
    })
    const { user } = await payload.login({ collection: 'users', data: { email: 'admin@example.com', password } })
    admin = { ...user, collection: 'users' } as never

    const second = await word('zweite', 1, 20)
    const first = await word('erste', 1, 10)
    const done = await word('fertig', 1, 15, 'হয়ে গেছে')
    const later = await word('spaet', 2, 5)
    await example(second, 'Satz zwei.')
    await example(first, 'Satz eins.')
    await example(done, 'Satz fertig.', 'শেষ')
    await example(later, 'Satz spät.')
  }, 240_000)

  afterAll(async () => {
    await close?.()
  })

  const batchOneMissing: Where = { and: [{ batch: { equals: 1 } }, { 'review.banglaStatus': { equals: 'missing' } }] }

  test('words of batch 1 missing Bangla, in rank order', async () => {
    expect((await list('words', batchOneMissing, 'rank')).map((doc) => doc.headword)).toEqual(['erste', 'zweite'])
  })

  test('examples of batch 1 missing Bangla, in the rank order of their words', async () => {
    const docs = await list('examples', batchOneMissing, 'rank')
    expect(docs.map((doc) => [doc.germanSentence, doc.batch, doc.rank])).toEqual([
      ['Satz eins.', 1, 10],
      ['Satz zwei.', 1, 20],
    ])
  })

  test('reading sentences filter by batch and status', async () => {
    await payload.create({
      collection: 'reading-pool',
      data: { _status: 'published', batch: 1, english: { translation: 'A.' }, germanSentence: 'A.', kind: 'learner-sentence' } as never,
      overrideAccess: true,
    })
    expect(await list('reading-pool', batchOneMissing, 'order')).toHaveLength(1)
  })

  test('every collection with Bangla offers the status as a list column', () => {
    for (const slug of ['words', 'examples', 'reading-pool', 'phrases', 'grammar-topics', 'scenarios', 'memory-hooks', 'topic-tags'] as const) {
      expect(payload.collections[slug].config.admin.defaultColumns, slug).toContain('review.banglaStatus')
    }
    expect(payload.collections.examples.config.admin.defaultColumns).toEqual(expect.arrayContaining(['batch', 'rank']))
  })
})
