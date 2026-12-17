// @vitest-environment node
import type { CollectionSlug, GlobalSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { type ApiAccount, restApi } from '@/test/rest-api'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * What one request may read, through the API's own route file and on a real Postgres. The collections and globals come
 * from the Payload config, so a new one is included without a change here. Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL

async function configured() {
  const { collections, globals } = await (await import('../../../payload.config')).default
  const listed = {
    // Payload's own list of migrations has no API.
    collections: collections.filter(({ endpoints }) => endpoints).map(({ slug }) => slug as CollectionSlug),
    globalsWithVersions: globals.filter(({ versions }) => versions).map(({ slug }) => slug as GlobalSlug),
    withVersions: collections.filter(({ versions }) => versions).map(({ slug }) => slug as CollectionSlug),
  }
  // `realPayload` loads the config again, on the test's own database.
  vi.resetModules()
  return listed
}

const { collections, globalsWithVersions, withVersions } = await configured()

/** Ways to ask for more than a page. */
const everything = [
  'limit=0',
  'limit=101',
  'limit=1000000',
  'limit=1e6',
  'limit=-1',
  'limit=Infinity',
  'limit=0.5',
  'limit=10.5',
  'limit[]=0',
  'limit[0]=5000',
  'limit=0&limit=0',
  'l%69mit=%30',
  'pagination=false',
  'pagination=false&limit=',
  'pagination=false&limit=all',
  'pagination=false&limit=5000',
]

const TAGS = 105

/** Payload's own store, what the emails need (#107) and the sum of the AI's costs (#131), which nobody may read over the API. */
const closed: CollectionSlug[] = ['account-links', 'ai-spending', 'email-counts', 'payload-kv']

describe.skipIf(!url)('what one API request may read (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('limits105'))
    api = restApi(payload)
    admin = await api.account('admin', 'admin')
    for (let number = 1; number <= TAGS; number += 1) {
      await payload.create({
        collection: 'topic-tags',
        data: {
          _status: 'published',
          english: { description: `Tag ${number}` },
          lifecycleStatus: 'active',
          name: `Tag ${number}`,
          slug: `tag-${number}`,
          sortOrder: number,
        },
        overrideAccess: true,
      })
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('the walk covers collections of the app and of Payload', () => {
    expect(collections).toEqual(expect.arrayContaining(['words', 'users', 'payload-preferences']))
    expect(withVersions).toContain('words')
    expect(globalsWithVersions).toContain('gender-images')
  })

  describe('page size', () => {
    test.each(everything)('a list asked for with ?%s has 100 documents and says that there are more', async (query) => {
      const { body, status } = await api.call('GET', `topic-tags?${query}&depth=0`, admin)

      expect(status).toBe(200)
      expect(body.docs).toHaveLength(100)
      expect(body).toMatchObject({ hasNextPage: true, limit: 100, totalDocs: TAGS })
    })

    test.each(['limit=100', 'limit=7', 'limit=7&pagination=false'])('?%s is answered as asked', async (query) => {
      const { body } = await api.call('GET', `topic-tags?${query}&depth=0`, admin)

      expect(body.docs).toHaveLength(Number(/\d+/.exec(query)))
    })

    test('a list asked for without a size has the usual 10 documents', async () => {
      expect((await api.call('GET', 'topic-tags?depth=0', admin)).body.docs).toHaveLength(10)
    })

    test('the pages after the first hold the rest', async () => {
      const { body } = await api.call('GET', 'topic-tags?limit=0&page=2&depth=0', admin)

      expect(body.docs).toHaveLength(TAGS - 100)
      expect(body.hasNextPage).toBe(false)
    })

    test('a visitor gets no more than the admin', async () => {
      const { body } = await api.call('GET', 'topic-tags?limit=0&depth=0', null)

      expect(body.docs).toHaveLength(100)
      expect(body.totalDocs).toBe(TAGS)
    })

    test.each(collections)('a list of %s has at most 100 documents', async (slug) => {
      for (const query of ['limit=0', 'limit=1000000', 'pagination=false']) {
        const { body, status } = await api.call('GET', `${slug}?${query}&depth=0`, admin)

        expect(status, query).toBe(closed.includes(slug) ? 403 : 200)
        if (status === 200) expect(body.limit, query).toBe(100)
      }
    })

    test.each(withVersions)('a list of the versions of %s has at most 100 versions', async (slug) => {
      for (const query of ['limit=0', 'limit=1000000', 'pagination=false']) {
        const { body, status } = await api.call('GET', `${slug}/versions?${query}&depth=0`, admin)

        expect(status, query).toBe(200)
        expect(body.limit, query).toBe(100)
      }
    })

    test('no more than 100 versions come back when there are more', async () => {
      const { body } = await api.call('GET', 'topic-tags/versions?limit=0&depth=0', admin)

      expect(body.docs).toHaveLength(100)
      expect(body.totalDocs).toBeGreaterThanOrEqual(TAGS)
    })

    test.each(globalsWithVersions)('a list of the versions of the global %s has at most 100 versions', async (slug) => {
      for (const query of ['limit=0', 'limit=1000000', 'pagination=false']) {
        const { body, status } = await api.call('GET', `globals/${slug}/versions?${query}&depth=0`, admin)

        expect(status, query).toBe(200)
        expect(body.limit, query).toBe(100)
      }
    })

    test.each(['X-Payload-HTTP-Method-Override', 'X-HTTP-Method-Override'])(
      'a list asked for in the body of a POST with %s has at most 100 documents',
      async (header) => {
        const { body, status } = await api.call('POST', 'topic-tags', admin, undefined, {
          body: 'limit=0&depth=0',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', [header]: 'GET' },
        })

        expect(status).toBe(200)
        expect(body.docs).toHaveLength(100)
      },
    )

    test('a count counts everything', async () => {
      expect((await api.call('GET', 'topic-tags/count?limit=1', admin)).body).toEqual({ totalDocs: TAGS })
    })

    test('there is no GraphQL API', async () => {
      const query = { query: '{ TopicTags(limit: 0) { docs { id } } }' }

      expect((await api.call('POST', 'graphql', admin, query)).status).toBe(404)
      expect((await api.call('GET', 'graphql?query={TopicTags{totalDocs}}', admin)).status).toBe(404)
    })
  })

  test('a read answers with the stored document, not with one sent along', async () => {
    const id = (await api.call('GET', 'topic-tags?limit=1&depth=0', null)).body.docs[0].id
    const data = { id, name: 'Sent along' }
    const inQuery = await api.call('GET', `topic-tags/${id}?data=${JSON.stringify(data)}`, null)
    const inJson = await api.call('POST', `topic-tags/${id}`, null, { data }, {
      headers: { 'X-Payload-HTTP-Method-Override': 'GET' },
    })
    const ofGlobal = await api.call('GET', `globals/gender-images?data=${JSON.stringify(data)}`, null)

    expect(inQuery.body.name).toMatch(/^Tag \d+$/)
    expect(inJson.body.name).toMatch(/^Tag \d+$/)
    expect(ofGlobal.status).toBe(200)
    expect(ofGlobal.body).not.toHaveProperty('name')
  })

  describe('depth', () => {
    /** A topic whose explanation links to the next topic, five times over. */
    let first: number | string

    const linkingTo = (value?: number | string) => ({
      root: {
        children: [
          {
            children:
              value === undefined
                ? []
                : [
                    {
                      children: [],
                      direction: null,
                      fields: { doc: { relationTo: 'grammar-topics', value }, linkType: 'internal', newTab: false },
                      format: '',
                      id: `link-${value}`,
                      indent: 0,
                      type: 'link',
                      version: 3,
                    },
                  ],
            direction: null,
            format: '',
            indent: 0,
            type: 'paragraph',
            version: 1,
          },
        ],
        direction: null,
        format: '',
        indent: 0,
        type: 'root',
        version: 1,
      },
    })

    /** How many topics hang inside one another, counted from the first one. */
    function levels(topic: unknown): number {
      const { bangla } = topic as { bangla?: { explanation?: ReturnType<typeof linkingTo> } }
      const next: unknown = bangla?.explanation?.root.children[0].children[0]?.fields.doc.value
      return next !== null && typeof next === 'object' ? 1 + levels(next) : 0
    }

    beforeAll(async () => {
      let next: number | string | undefined
      for (let number = 5; number >= 0; number -= 1) {
        const topic = await payload.create({
          collection: 'grammar-topics',
          data: { bangla: { explanation: linkingTo(next) }, slug: `chain-${number}`, title: `Chain ${number}` } as never,
          draft: true,
          overrideAccess: true,
        })
        next = topic.id
      }
      first = next as number | string
    })

    test('the chain is longer than the limit', async () => {
      expect(levels(await payload.findByID({ collection: 'grammar-topics', depth: 5, draft: true, id: first }))).toBe(5)
    })

    test.each(['depth=10', 'depth=3', 'depth=Infinity', 'depth=1e3', 'depth[]=9', 'depth=9&depth=9', 'depth=all', 'depth=10&depth=0', ''])(
      'a document asked for with ?%s holds two levels of related documents',
      async (query) => {
        const { body, status } = await api.call('GET', `grammar-topics/${first}?draft=true&${query}`, admin)

        expect(status).toBe(200)
        expect(levels(body)).toBe(2)
      },
    )

    test.each([
      ['depth=0', 0],
      ['depth=1', 1],
      ['depth=2', 2],
    ])('?%s is answered as asked', async (query, expected) => {
      expect(levels((await api.call('GET', `grammar-topics/${first}?draft=true&${query}`, admin)).body)).toBe(expected)
    })

    test('a list and a list of versions hold two levels', async () => {
      const query = 'depth=10&limit=1&where'
      const list = await api.call('GET', `grammar-topics?draft=true&${query}[slug][equals]=chain-0`, admin)
      const versions = await api.call('GET', `grammar-topics/versions?${query}[parent][equals]=${first}`, admin)
      const version = await api.call('GET', `grammar-topics/versions/${versions.body.docs[0].id}?depth=10`, admin)

      expect(levels(list.body.docs[0])).toBe(2)
      expect(levels(versions.body.docs[0].version)).toBe(2)
      expect(levels(version.body.version)).toBe(2)
    })

    test('the answer to a change holds two levels', async () => {
      const { body, status } = await api.call('PATCH', `grammar-topics/${first}?draft=true&depth=10`, admin, {
        title: 'Chain 0 again',
      })

      expect(status).toBe(200)
      expect(levels(body.doc)).toBe(2)
    })

    test('a document asked for in the JSON of a POST holds two levels', async () => {
      const headers = { 'X-Payload-HTTP-Method-Override': 'GET' }
      const { body } = await api.call('POST', `grammar-topics/${first}`, admin, { depth: 10, draft: 'true' }, { headers })

      expect(levels(body)).toBe(2)
    })
  })

  describe('reads that are not API requests', () => {
    test.each([{ limit: 0 }, { pagination: false }, { limit: 5000 }])('get everything they ask for: %j', async (ask) => {
      const { docs } = await payload.find({ collection: 'topic-tags', depth: 0, ...ask })

      expect(docs).toHaveLength(TAGS)
    })

    test('get everything they ask for in a hook of an API request too', async () => {
      const read: number[] = []
      const { hooks } = payload.collections['topic-tags'].config
      const hook: (typeof hooks.beforeOperation)[number] = async ({ context, req }) => {
        if (context.reading) return
        context.reading = true
        const { docs } = await req.payload.find({ collection: 'topic-tags', context, depth: 0, limit: 0, req })
        read.push(docs.length)
      }
      hooks.beforeOperation.push(hook)
      const { body } = await api.call('GET', 'topic-tags?limit=1&depth=0', admin)
      hooks.beforeOperation.splice(hooks.beforeOperation.indexOf(hook), 1)

      expect(read).toEqual([TAGS])
      expect(body.docs).toHaveLength(1)
    })
  })

  // Last: these change and delete the tags the other tests read. `limit=0` is what the admin sends for a selection.
  describe('a change to many documents at once', { timeout: 30_000 }, () => {
    const all = 'limit=0&where[sortOrder][greater_than]=0'

    /** The admin counts the documents in the answer; their content it does not need. */
    function expectAllNamedButOnePageWhole(docs: Record<string, unknown>[]) {
      expect(new Set(docs.map(({ id }) => id)).size).toBe(TAGS)
      expect(docs.slice(0, 100).every((doc) => 'name' in doc)).toBe(true)
      expect(docs.slice(100).map((doc) => Object.keys(doc))).toEqual(Array(TAGS - 100).fill(['id']))
    }

    test('changes all of them, and answers with one page of them', async () => {
      const { body, status } = await api.call('PATCH', `topic-tags?${all}`, admin, {
        english: { description: 'Changed at once' },
      })
      const changed = await payload.count({
        collection: 'topic-tags',
        where: { 'english.description': { equals: 'Changed at once' } },
      })

      expect(status).toBe(200)
      expect(changed.totalDocs).toBe(TAGS)
      expect(body.message).toContain(String(TAGS))
      expectAllNamedButOnePageWhole(body.docs)
    })

    test('answers with whole documents up to one page', async () => {
      const { body } = await api.call('PATCH', 'topic-tags?where[sortOrder][less_than]=6', admin, { sortOrder: 5 })

      expect(body.docs).toHaveLength(5)
      expect(body.docs.every((doc: object) => 'name' in doc)).toBe(true)
    })

    test('deletes all of them, and answers with one page of them', async () => {
      const { body, status } = await api.call('DELETE', `topic-tags?${all}`, admin)

      expect(status).toBe(200)
      expect((await payload.count({ collection: 'topic-tags' })).totalDocs).toBe(0)
      expectAllNamedButOnePageWhole(body.docs)
    })
  })
})
