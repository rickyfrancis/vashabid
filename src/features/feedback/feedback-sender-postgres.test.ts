// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createContent, type TestContent } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/**
 * Who sent a report (#106): the server says it, from the session, and nobody
 * else can. On a real Postgres, where a database server is configured.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('the sender of feedback (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let content: TestContent
  let victim: ApiAccount
  const accounts = {} as Record<'admin' | 'editor' | 'learner', ApiAccount>

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('sender106'))
    api = restApi(payload)
    content = await createContent(payload)
    for (const role of ['admin', 'editor', 'learner'] as const) accounts[role] = await api.account(`Sender ${role}`, role)
    victim = await api.account('Named Learner', 'learner')
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const report = (extra: Record<string, unknown> = {}) => ({
    contentType: 'word',
    feedbackType: 'other',
    message: 'The second example is missing a comma.',
    related: { relationTo: 'words', value: content.word },
    relatedSlug: 'strand',
    submitterLocale: 'en',
    ...extra,
  })

  const stored = async (id: number) => (await payload.findByID({ collection: 'feedback', depth: 0, id, overrideAccess: true })).sender ?? null

  test.each(['visitor', 'learner', 'editor', 'admin'] as const)('a POST that names somebody else says who really sent it, as %s', async (role) => {
    const as = role === 'visitor' ? null : accounts[role]

    const { body, status } = await api.call('POST', 'feedback', as, report({ sender: victim.id }))

    expect(status).toBe(201)
    expect(await stored(body.doc.id)).toBe(as?.id ?? null)
    // Only editors and admins see it, also in the answer to the request itself.
    expect('sender' in body.doc).toBe(role === 'editor' || role === 'admin')
  })

  test.each(['editor', 'admin'] as const)('nobody changes it later, as %s', async (role) => {
    const { body } = await api.call('POST', 'feedback', accounts.learner, report())
    const id = body.doc.id as number

    for (const sender of [victim.id, null]) {
      expect((await api.call('PATCH', `feedback/${id}`, accounts[role], { sender, status: 'triaged' })).status).toBe(200)
      expect((await api.call('PATCH', `feedback?where[id][equals]=${id}`, accounts[role], { sender })).status).toBe(200)
    }

    expect(await stored(id)).toBe(accounts.learner.id)
  })

  test("a copy, which would carry a reporter's address under an editor's name, can't be made", async () => {
    const { body } = await api.call('POST', 'feedback', null, report({ email: 'reporter@example.com' }))
    const before = await payload.count({ collection: 'feedback', overrideAccess: true })

    expect((await api.call('POST', `feedback/${body.doc.id}/duplicate`, accounts.editor, {})).status).toBeGreaterThanOrEqual(400)

    expect(await payload.count({ collection: 'feedback', overrideAccess: true })).toEqual(before)
  })

  test('the form says who is signed in, and nobody for a visitor', async () => {
    // Imported once the database is this test's own: the module reads the Payload config.
    const { FeedbackService } = await import('./service')
    const lookup = { findPublishedBySlug: async () => ({ id: content.word }) } as never
    const service = new FeedbackService(undefined, lookup, lookup, lookup)
    const submission = (message: string) => ({ contentType: 'word', feedbackType: 'other', locale: 'bn', message, sender: victim.id, slug: 'strand' })
    const { id } = accounts.learner

    expect(await service.submit(submission('Sent by a learner.'), undefined, { accountStatus: 'active', id, role: 'learner' })).toEqual({ kind: 'success' })
    expect(await service.submit(submission('Sent by a visitor.'))).toEqual({ kind: 'success' })

    const { docs } = await payload.find({ collection: 'feedback', depth: 0, overrideAccess: true, where: { submitterLocale: { equals: 'bn' } } })
    expect(Object.fromEntries(docs.map(({ message, sender }) => [message, sender ?? null]))).toEqual({
      'Sent by a learner.': id,
      'Sent by a visitor.': null,
    })
  })
})
