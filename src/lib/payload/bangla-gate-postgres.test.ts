// @vitest-environment node
import { GRAPHQL_POST, REST_GET } from '@payloadcms/next/routes'
import type { CollectionSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { banglaCollections, type BanglaCollection } from '@/lib/content/bangla-texts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

import { banglaDocuments, type BanglaDocument } from './test-support/bangla-documents'

/**
 * The gate (#43): Bangla nobody has reviewed reaches editors and admins only,
 * and nobody else learns who reviewed any, by any way the API offers. Runs
 * where a database server is configured.
 */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>
type Reader = 'learner' | 'visitor'

const BANGLA = /[ঀ-৿]/
const readers: Reader[] = ['visitor', 'learner']
/** The Bangla fields of each collection a query could name. */
const banglaPaths: Record<BanglaCollection, string[]> = {
  examples: ['bangla.translation'],
  'grammar-topics': ['bangla.commonMistakes.mistake', 'examples.banglaExplanation'],
  'memory-hooks': ['bangla.keyword', 'bangla.scene'],
  phrases: ['bangla.meaning', 'bangla.explanation', 'bangla.exampleTranslation'],
  'reading-pool': ['bangla.translation'],
  scenarios: ['bangla.culturalNotes.note', 'dialogue.banglaExplanation'],
  'topic-tags': ['bangla.description'],
  words: ['bangla.meanings.meaning', 'bangla.explanation', 'bangla.romanizedHelper'],
}
const REVIEWER = { email: 'reviewer-of-bangla@example.com', name: 'Reviewer Name' }

describe.skipIf(!url)('who sees Bangla and its review (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let documents: Record<BanglaCollection, BanglaDocument>
  const tokens: Partial<Record<'editor' | Reader, string>> = {}
  /** Per collection: a document with unreviewed Bangla and one with reviewed Bangla. */
  const unreviewed = {} as Record<BanglaCollection, number>
  const reviewed = {} as Record<BanglaCollection, number>
  let admin: never
  /** Documents that lead to others with unreviewed Bangla. */
  let linking: { example: number; word: number }

  async function account(role: 'admin' | 'editor' | 'learner', email: string, displayName: string) {
    const password = 'a-long-enough-password'
    await payload.create({
      collection: 'users',
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { accountStatus: 'active', displayName, email, password, role, supportMode: 'en', uiLocale: 'en', startPage: 'home' },
      overrideAccess: true,
    })
    const login = await payload.login({ collection: 'users', data: { email, password } })
    return { token: login.token!, user: { ...login.user, collection: 'users' } as never }
  }

  async function get(route: string, as: 'editor' | Reader) {
    const config = (await import('../../../payload.config')).default
    const token = tokens[as]
    const request = new Request(`http://localhost/api/${route}`, { headers: token ? { Authorization: `JWT ${token}` } : {} })
    const slug = new URL(request.url).pathname.split('/').slice(2)
    const response = await REST_GET(config)(request, { params: Promise.resolve({ slug }) })
    return { body: await response.text(), status: response.status }
  }

  async function graphql(query: string, as: 'editor' | Reader) {
    const config = (await import('../../../payload.config')).default
    const token = tokens[as]
    const request = new Request('http://localhost/api/graphql', {
      body: JSON.stringify({ query }),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `JWT ${token}` } : {}) },
      method: 'POST',
    })
    const response = await GRAPHQL_POST(config)(request)
    return { body: await response.text(), status: response.status }
  }

  const create = async (collection: BanglaCollection, extra: Data = {}) => {
    const data = await documents[collection].data()
    return (
      await payload.create({
        collection: collection as CollectionSlug,
        data: { ...data, ...documents[collection].everyField(data), _status: 'published', ...extra } as never,
        overrideAccess: true,
      })
    ).id as number
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('bangla_gate'))
    const reviewer = await account('admin', REVIEWER.email, REVIEWER.name)
    admin = reviewer.user
    tokens.editor = (await account('editor', 'editor@example.com', 'Editor')).token
    tokens.learner = (await account('learner', 'learner@example.com', 'Learner')).token
    documents = banglaDocuments(payload)

    for (const collection of banglaCollections) {
      unreviewed[collection] = await create(collection)
      reviewed[collection] = await create(collection)
      await payload.update({
        collection: collection as CollectionSlug,
        data: { review: { banglaReviewed: true } } as never,
        id: reviewed[collection],
        overrideAccess: false,
        user: admin,
      })
      // An editor's reviewed draft on top of the unreviewed document: not published, so not public.
      await payload.update({
        collection: collection as CollectionSlug,
        data: { _status: 'draft', review: { banglaReviewed: true } } as never,
        draft: true,
        id: unreviewed[collection],
        overrideAccess: true,
      })
    }
    const related = await create('words', { topicTags: [unreviewed['topic-tags']] })
    const word = await create('words', { relatedWords: [unreviewed.words, related], topicTags: [unreviewed['topic-tags']] })
    const example = await create('examples', { bangla: { translation: null }, word: unreviewed.words })
    linking = { example, word }
  }, 300_000)

  afterAll(async () => {
    await close?.()
  })

  describe.each(banglaCollections)('%s', (collection) => {
    test.each(readers)('gives a %s no unreviewed Bangla', async (reader) => {
      const id = unreviewed[collection]
      for (const route of [`${collection}/${id}?depth=2`, `${collection}?depth=2&limit=50&where[id][equals]=${id}`]) {
        const { body, status } = await get(route, reader)
        expect(status, route).toBe(200)
        expect(body, route).toContain(`"id":${id}`)
        expect(body, route).not.toMatch(BANGLA)
      }
      // The reviewed draft on top is nobody's but the editors'.
      for (const route of [`${collection}/${id}?depth=2&draft=true`, `${collection}?draft=true&limit=50&where[id][equals]=${id}`]) {
        expect((await get(route, reader)).body, route).not.toMatch(BANGLA)
      }
      expect((await get(`${collection}/versions?limit=100`, reader)).status).toBe(403)
    })

    test('gives an editor the unreviewed Bangla', async () => {
      expect((await get(`${collection}/${unreviewed[collection]}`, 'editor')).body).toMatch(BANGLA)
    })

    test.each(readers)('gives a %s reviewed Bangla, but nothing about the review', async (reader) => {
      const id = reviewed[collection]
      for (const route of [`${collection}/${id}?depth=2`, `${collection}?depth=2&where[id][equals]=${id}`]) {
        const { body } = await get(route, reader)
        expect(body, route).toMatch(BANGLA)
        for (const secret of ['banglaStatus', 'banglaReviewedBy', 'banglaReviewedAt', 'banglaSourceFingerprint', REVIEWER.email, REVIEWER.name]) {
          expect(body, `${route}: ${secret}`).not.toContain(secret)
        }
      }
    })

    test.each(readers)('lets a %s find nothing out by asking for documents by their Bangla or review', async (reader) => {
      for (const where of ['review.banglaStatus][equals]=reviewed', 'review.banglaReviewedAt][exists]=true', 'review.banglaReviewedBy][exists]=true', 'review.banglaSourceFingerprint][exists]=true']) {
        const { status } = await get(`${collection}?where[${where}`, reader)
        expect(status, where).toBeGreaterThanOrEqual(400)
      }
    })
  })

  test.each(readers)('a %s cannot find unreviewed Bangla by querying it', async (reader) => {
    for (const collection of banglaCollections) {
      for (const path of banglaPaths[collection]) {
        const { body, status } = await get(`${collection}?where[${path}][exists]=true`, reader)
        expect(status, `${collection} ${path}: ${body.slice(0, 200)}`).toBeGreaterThanOrEqual(400)
      }
    }
  })

  // Sorting by a value would tell it, and `select` must not leave the gate without what it reads.
  test.each(readers)('a %s learns nothing by sorting on Bangla or its review', async (reader) => {
    for (const collection of banglaCollections) {
      for (const path of [...banglaPaths[collection], 'review.banglaStatus', 'review.banglaReviewedBy', 'review.banglaReviewedAt']) {
        for (const sort of [path, `-${path}`]) {
          const { body, status } = await get(`${collection}?sort=${sort}`, reader)
          expect(status, `${collection} ${sort}: ${body.slice(0, 200)}`).toBeGreaterThanOrEqual(400)
        }
      }
    }
  })

  test.each(readers)('a %s selecting the Bangla gets none that is unreviewed, and no review record', async (reader) => {
    for (const collection of banglaCollections) {
      for (const select of ['select[bangla]=true', 'select[bangla]=true&select[review]=true']) {
        const hidden = await get(`${collection}?${select}&depth=2&where[id][equals]=${unreviewed[collection]}`, reader)
        expect(hidden.status, `${collection} ${select}`).toBe(200)
        expect(hidden.body, `${collection} ${select}`).toContain(`"id":${unreviewed[collection]}`)
        expect(hidden.body, `${collection} ${select}`).not.toMatch(BANGLA)

        const shown = await get(`${collection}/${reviewed[collection]}?${select}&depth=2`, reader)
        for (const secret of ['banglaStatus', 'banglaReviewedBy', 'banglaReviewedAt', 'banglaSourceFingerprint', REVIEWER.email]) {
          expect(shown.body, `${collection} ${select}: ${secret}`).not.toContain(secret)
        }
      }
    }
  })

  test.each(readers)('a %s following relations gets no unreviewed Bangla', async (reader) => {
    for (const route of [`words/${linking.word}?depth=3`, `examples/${linking.example}?depth=3`, `memory-hooks/${unreviewed['memory-hooks']}?depth=3`]) {
      const { body, status } = await get(route, reader)
      expect(status, route).toBe(200)
      expect(body, route).not.toMatch(BANGLA)
      expect(body, route).not.toContain(REVIEWER.email)
    }
  })

  test.each(readers)('a %s gets no unreviewed Bangla or reviewer through GraphQL', async (reader) => {
    const record = 'review { banglaReviewed banglaStatus banglaReviewedAt banglaSourceFingerprint banglaReviewedBy { email } }'
    const queries = (id: Record<BanglaCollection, number>): Record<BanglaCollection, string> => ({
      examples: `{ Example(id: ${id.examples}) { bangla { translation } ${record} word { bangla { explanation meanings { meaning } } } } }`,
      'grammar-topics': `{ GrammarTopic(id: ${id['grammar-topics']}) { bangla { explanation commonMistakes { mistake } } examples { banglaExplanation } ${record} } }`,
      'memory-hooks': `{ MemoryHook(id: ${id['memory-hooks']}) { bangla { keyword scene } ${record} } }`,
      phrases: `{ Phrase(id: ${id.phrases}) { bangla { meaning explanation exampleTranslation } ${record} } }`,
      'reading-pool': `{ ReadingPool(id: ${id['reading-pool']}) { bangla { translation } ${record} } }`,
      scenarios: `{ Scenario(id: ${id.scenarios}) { bangla { explanation culturalNotes { note } } dialogue { banglaExplanation } ${record} } }`,
      'topic-tags': `{ TopicTag(id: ${id['topic-tags']}) { bangla { description } ${record} } }`,
      words: `{ Word(id: ${id.words}) { bangla { explanation romanizedHelper meanings { meaning } pronunciationHints { hint } commonMistakes { mistake } } ${record} } }`,
    })
    for (const collection of banglaCollections) {
      const hidden = await graphql(queries(unreviewed)[collection], reader)
      expect(hidden.body, collection).toContain('"data"')
      expect(hidden.body, collection).not.toContain('"errors"')
      expect(hidden.body, collection).not.toMatch(BANGLA)
      const shown = await graphql(queries(reviewed)[collection], reader)
      expect(shown.body, collection).toMatch(BANGLA)
      expect(shown.body, collection).not.toContain(REVIEWER.email)
      expect(shown.body, collection).not.toContain('"banglaStatus":"')
      expect(shown.body, collection).not.toContain('"banglaReviewedAt":"')
    }
  })
})
