// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import type { CollectionSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { banglaCollections, type BanglaCollection } from '@/lib/content/bangla-texts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

import { banglaDocuments, type BanglaDocument } from './test-support/bangla-documents'

/** The Bangla review record (#43) through Payload on a real Postgres. Runs where a database server is configured. */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>
type Review = {
  banglaReviewed?: boolean | null
  banglaReviewedAt?: null | string
  banglaReviewedBy?: null | number | { id: number }
  banglaSourceFingerprint?: null | string
  banglaStatus?: null | string
  banglaStillFits?: boolean | null
}

describe.skipIf(!url)('the Bangla review (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let documents: Record<BanglaCollection, BanglaDocument>
  const accounts = {} as Record<'admin' | 'editor' | 'learner' | 'second', { id: number; token: string; user: never }>

  async function account(name: keyof typeof accounts, role: 'admin' | 'editor' | 'learner') {
    const email = `${name}@example.com`
    const password = 'a-long-enough-password'
    await payload.create({
      collection: 'users',
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { accountStatus: 'active', displayName: name, email, password, role, supportMode: 'en', uiLocale: 'en', startPage: 'home' },
      overrideAccess: true,
    })
    const login = await payload.login({ collection: 'users', data: { email, password } })
    const user = { ...login.user, collection: 'users' } as never
    accounts[name] = { id: (login.user as { id: number }).id, token: login.token!, user }
  }

  async function rest(method: 'PATCH' | 'POST', route: string, as: keyof typeof accounts, body: Data) {
    const config = (await import('../../../payload.config')).default
    const request = new Request(`http://localhost/api/${route}`, {
      body: JSON.stringify(body),
      headers: { Authorization: `JWT ${accounts[as].token}`, 'Content-Type': 'application/json' },
      method,
    })
    const slug = new URL(request.url).pathname.split('/').slice(2)
    const response = await (method === 'PATCH' ? REST_PATCH : REST_POST)(config)(request, { params: Promise.resolve({ slug }) })
    return { body: await response.json(), status: response.status }
  }

  const make = async (collection: BanglaCollection, extra: Data = {}) =>
    (await payload.create({
      collection: collection as CollectionSlug,
      data: { ...(await documents[collection].data()), _status: 'published', ...extra } as never,
      overrideAccess: true,
    })) as unknown as Data & { id: number; review?: Review }

  /** A save as the admin panel makes it: with the account's own rights. */
  const save = async (collection: BanglaCollection, id: number, data: Data, as: keyof typeof accounts = 'admin') =>
    (await payload.update({
      collection: collection as CollectionSlug,
      data: data as never,
      depth: 0,
      id,
      overrideAccess: false,
      user: accounts[as].user,
    })) as unknown as Data & { review: Review }

  const read = async (collection: BanglaCollection, id: number) =>
    (await payload.findByID({ collection: collection as CollectionSlug, depth: 0, id, overrideAccess: true })) as unknown as Data & {
      review: Review
    }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('bangla_review'))
    await account('admin', 'admin')
    await account('second', 'admin')
    await account('editor', 'editor')
    await account('learner', 'learner')
    documents = banglaDocuments(payload)
  }, 240_000)

  afterAll(async () => {
    await close?.()
  })

  describe.each(banglaCollections)('%s', (collection) => {
    test('goes from missing to to review, reviewed, outdated and reviewed again', async () => {
      const { bangla, changedBangla, changedSource } = documents[collection]
      const { id, review } = await make(collection)
      expect(review?.banglaStatus).toBe('missing')

      const entered = await save(collection, id, bangla)
      expect(entered.review).toMatchObject({ banglaStatus: 'to-review' })
      expect(entered.review.banglaReviewedBy ?? null).toBeNull()

      const before = Date.now()
      const reviewed = await save(collection, id, { review: { banglaReviewed: true } })
      expect(reviewed.review).toMatchObject({ banglaReviewedBy: accounts.admin.id, banglaStatus: 'reviewed' })
      expect(Date.parse(reviewed.review.banglaReviewedAt!)).toBeGreaterThanOrEqual(before)

      const again = await save(collection, id, {})
      expect(again.review.banglaReviewedAt).toBe(reviewed.review.banglaReviewedAt)

      const outdated = await save(collection, id, changedSource, 'second')
      expect(outdated.review).toMatchObject({ banglaReviewedBy: accounts.admin.id, banglaReviewed: true, banglaStatus: 'outdated' })

      const confirmed = await save(collection, id, { review: { banglaStillFits: true } }, 'second')
      expect(confirmed.review).toMatchObject({ banglaReviewedBy: accounts.second.id, banglaStatus: 'reviewed' })
      expect((await read(collection, id)).review.banglaStillFits ?? false).toBe(false)

      const edited = await save(collection, id, changedBangla)
      expect(edited.review).toMatchObject({ banglaReviewed: true, banglaReviewedBy: accounts.admin.id, banglaStatus: 'reviewed' })

      expect((await read(collection, id)).review).toMatchObject({ banglaReviewedBy: accounts.admin.id, banglaStatus: 'reviewed' })
    })

    test('is refused as reviewed without Bangla', async () => {
      const { id } = await make(collection)
      const response = await rest('PATCH', `${collection}/${id}`, 'admin', { review: { banglaReviewed: true } })
      expect(response.status).toBe(400)
      expect(JSON.stringify(response.body)).toContain('no Bangla')
      expect((await read(collection, id)).review).toMatchObject({ banglaReviewed: false, banglaStatus: 'missing' })
    })

    test('has a record nobody can write by hand', async () => {
      const { id } = await make(collection)
      await save(collection, id, documents[collection].bangla)
      const forged = {
        banglaReviewedAt: '2001-01-01T00:00:00.000Z',
        banglaReviewedBy: accounts.learner.id,
        banglaSourceFingerprint: 'forged',
        banglaStatus: 'reviewed',
      }
      expect((await rest('PATCH', `${collection}/${id}`, 'admin', { review: forged })).status).toBe(200)
      expect((await read(collection, id)).review).toMatchObject({ banglaStatus: 'to-review' })
      expect((await read(collection, id)).review.banglaReviewedBy ?? null).toBeNull()

      expect((await rest('PATCH', `${collection}/${id}`, 'admin', { review: { ...forged, banglaReviewed: true } })).status).toBe(200)
      const { review } = await read(collection, id)
      expect(review.banglaReviewedBy).toBe(accounts.admin.id)
      expect(review.banglaReviewedAt).not.toBe(forged.banglaReviewedAt)
      expect(review.banglaSourceFingerprint).not.toBe('forged')
    })
  })

  test('an editor reviews on a draft, and publishing it keeps them as the reviewer', async () => {
    const { id } = await make('examples')
    await save('examples', id, documents.examples.bangla)
    const draft = await rest('PATCH', `examples/${id}?draft=true`, 'editor', { review: { banglaReviewed: true } })
    expect(draft.status).toBe(200)
    await rest('PATCH', `examples/${id}`, 'admin', { _status: 'published' })
    expect((await read('examples', id)).review).toMatchObject({ banglaReviewedBy: accounts.editor.id, banglaStatus: 'reviewed' })
  })

  test('restoring a version records who brought back the reviewed Bangla', async () => {
    const { id } = await make('examples')
    await save('examples', id, { ...documents.examples.bangla, review: { banglaReviewed: true } })
    const { docs } = await payload.findVersions({ collection: 'examples', limit: 1, overrideAccess: true, sort: '-createdAt', where: { parent: { equals: id } } })
    await save('examples', id, documents.examples.changedBangla)

    await payload.restoreVersion({ collection: 'examples', id: docs[0].id, overrideAccess: false, user: accounts.second.user })

    expect((await read('examples', id)).review).toMatchObject({ banglaReviewed: true, banglaReviewedBy: accounts.second.id, banglaStatus: 'reviewed' })
  })

  test.each([
    ['its Bangla replaced', 'examples', {}],
    ['the review unticked', 'examples', { review: { banglaReviewed: false } }],
  ] as const)('restoring an outdated version, after %s, brings it back outdated', async (_, collection, since) => {
    const { changedBangla, bangla, changedSource } = documents[collection]
    const { id } = await make(collection)
    await save(collection, id, { ...bangla, review: { banglaReviewed: true } })
    await save(collection, id, changedSource)
    const { docs } = await payload.findVersions({ collection, limit: 1, overrideAccess: true, sort: '-createdAt', where: { parent: { equals: id } } })
    const basis = (await read(collection, id)).review.banglaSourceFingerprint
    await save(collection, id, 'review' in since ? since : changedBangla)

    await payload.restoreVersion({ collection, id: docs[0].id, overrideAccess: false, user: accounts.second.user })

    const restored = await read(collection, id)
    expect(restored).toMatchObject(bangla)
    expect(restored.review).toMatchObject({
      banglaReviewed: true,
      banglaReviewedBy: accounts.second.id,
      banglaSourceFingerprint: basis,
      banglaStatus: 'outdated',
    })
  })

  test('deleting the reviewer’s account leaves the Bangla reviewed, by nobody', async () => {
    await account('leaving' as 'second', 'admin')
    const { id } = await make('examples')
    await save('examples', id, { ...documents.examples.bangla, review: { banglaReviewed: true } }, 'leaving' as 'second')

    await payload.delete({ collection: 'users', id: accounts['leaving' as 'second'].id, overrideAccess: true })

    const { review } = await read('examples', id)
    expect(review).toMatchObject({ banglaReviewed: true, banglaStatus: 'reviewed' })
    expect(review.banglaReviewedBy ?? null).toBeNull()
  })

  test('Bangla reviewed before there was a record stays reviewed, by nobody at no time, and is outdated by a later change', async () => {
    const { id } = await make('examples')
    await save('examples', id, documents.examples.bangla)
    const db = (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<unknown> } }).drizzle
    await db.execute(sql`UPDATE "examples" SET "review_bangla_reviewed" = true, "review_bangla_status" = 'reviewed' WHERE "id" = ${id}`)
    await db.execute(sql`UPDATE "_examples_v" SET "version_review_bangla_reviewed" = true, "version_review_bangla_status" = 'reviewed' WHERE "parent_id" = ${id}`)

    const untouched = await save('examples', id, {})
    expect(untouched.review).toMatchObject({ banglaStatus: 'reviewed' })
    expect(untouched.review.banglaReviewedBy ?? null).toBeNull()
    expect(untouched.review.banglaReviewedAt ?? null).toBeNull()

    const changed = await save('examples', id, documents.examples.changedSource)
    expect(changed.review).toMatchObject({ banglaReviewed: true, banglaStatus: 'outdated' })
  })
})
