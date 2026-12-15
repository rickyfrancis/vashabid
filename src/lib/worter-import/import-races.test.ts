// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import type { PreparedWord } from './bundle'
import { conflictActionEndpoints } from './conflict-endpoints'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { realPayload } from './test-support/real-payload'
import { noWordMeasures } from './word-measures'

/**
 * The races around one imported document, on a real Postgres: the import,
 * the conflict actions and an editor's save each decide on what they read,
 * so each takes the document's lock before reading. Each test pauses one of
 * them at a chosen point and lets another run meanwhile. Runs where a
 * database server is configured (CI has one; locally `.env.local`); the
 * database is its own and is dropped afterwards.
 */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>
type FindArgs = Parameters<Payload['find']>[0]

const word = (key: string, overrides: Partial<PreparedWord> = {}): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['man', 'husband'],
  gender: 'der',
  headword: `der ${key}`,
  importKey: `${key}|noun`,
  lemma: key,
  measures: noWordMeasures,
  rank: 81,
  slug: `der-${key.toLowerCase()}`,
  usageLabels: [],
  wordType: 'noun',
  ...overrides,
})

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => (resolve = done))
  return { promise, resolve }
}

describe.skipIf(!url)('races around one imported document (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let editor: Data

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('races'))
    editor = (await payload.create({
      collection: 'users',
      data: {
        accountStatus: 'active',
        displayName: 'Race Editor',
        email: 'race-editor@example.com',
        password: 'race-editor-password',
        role: 'editor',
        uiLocale: 'en',
      } as never,
      overrideAccess: true,
    })) as unknown as Data
    // A new account starts as a learner; an admin makes it an editor.
    editor = (await payload.update({
      collection: 'users',
      data: { role: 'editor' } as never,
      id: editor.id as number,
      overrideAccess: true,
    })) as unknown as Data
    expect(editor).toMatchObject({ accountStatus: 'active', role: 'editor' })
  }, 120_000)

  afterAll(async () => {
    await close?.()
  })

  /**
   * Holds the first `find` the matcher picks until released: the read itself
   * happens, its caller waits with what it read.
   */
  function pauseAfterFind(matches: (args: FindArgs) => boolean) {
    const reached = deferred()
    const release = deferred()
    const find = payload.find.bind(payload)
    let paused = false
    const spy = vi.spyOn(payload, 'find').mockImplementation((async (args: FindArgs) => {
      const result = await find(args as never)
      if (!paused && matches(args)) {
        paused = true
        reached.resolve()
        await release.promise
      }
      return result
    }) as never)
    return {
      reached: reached.promise,
      release: () => {
        release.resolve()
        spy.mockRestore()
      },
    }
  }

  /** Until a statement waits on a lock, or the given work is done, or 5 s passed. */
  async function waitingOrDone(work: Promise<unknown>) {
    let done = false
    void work.then(
      () => (done = true),
      () => (done = true),
    )
    const db = (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: Data[] }> } }).drizzle
    for (let tries = 0; tries < 100 && !done; tries += 1) {
      const { rows } = await db.execute(
        // In this database only: other test files wait for locks on the same server.
        sql`SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )
      if (Number(rows[0]?.waiting) > 0) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }

  /** The import's read of the words' open conflicts, before it goes through the words. */
  const importReadsOpenWordConflicts = (args: FindArgs) =>
    args.collection === 'import-conflicts' && args.pagination === false && JSON.stringify(args.where).includes('"words"')

  /** A conflict action as the admin's buttons send it, through the endpoint, in its own transaction. */
  async function action(name: 'keep' | 'take', conflict: Data, fingerprint = String(conflict.incomingFingerprint)) {
    const req = (await createLocalReq({ user: { ...editor, collection: 'users' } as never }, payload)) as PayloadRequest
    Object.assign(req, {
      json: async () => ({ incomingFingerprint: fingerprint }),
      routeParams: { id: String(conflict.id) },
    })
    const endpoint = conflictActionEndpoints.find((entry) => entry.path === `/:id/${name}`)!
    return { req, run: () => endpoint.handler(req) as Promise<Response> }
  }

  async function latest(id: number, draft = true) {
    const { docs } = await payload.find({
      collection: 'words',
      depth: 0,
      draft,
      limit: 1,
      overrideAccess: true,
      where: { id: { equals: id } },
    })
    return docs[0] as unknown as Data
  }

  async function conflictsOf(importKey: string) {
    const { docs } = await payload.find({
      collection: 'import-conflicts',
      depth: 0,
      overrideAccess: true,
      sort: 'createdAt',
      where: { importKey: { equals: importKey } },
    })
    return docs as unknown as Data[]
  }

  /** First import, an admin's edit (published), then Wörter changes the word: an open conflict. */
  async function conflicted(key: string) {
    const original = word(key)
    await loadBundle(payload, preparedBundle({ words: [original] }))
    const id = (await payload.find({ collection: 'words', overrideAccess: true, where: { lemma: { equals: key } } }))
      .docs[0].id as number
    await payload.update({
      collection: 'words',
      data: { english: { meanings: [{ meaning: `${key} (edited)` }] } } as never,
      id,
      overrideAccess: true,
    })
    const changed = word(key, { englishTerms: ['man', 'husband', 'guy'], rank: 82 })
    await loadBundle(payload, preparedBundle({ words: [changed] }))
    const [conflict] = await conflictsOf(`${key}|noun`)
    expect(conflict).toMatchObject({ status: 'open' })
    return { changed, conflict, id, original }
  }

  test('keep mine while an import runs: the import decides again on what it finds then', async () => {
    const { changed, conflict, id } = await conflicted('Keepwhile')
    const newer = word('Keepwhile', { englishTerms: ['man', 'husband', 'guy', 'fellow'], rank: 83 })

    // The import has read the open conflicts (the one above among them) ...
    const pause = pauseAfterFind(importReadsOpenWordConflicts)
    const importing = loadBundle(payload, preparedBundle({ words: [newer] }))
    await pause.reached
    // ... when the editor keeps theirs.
    const kept = await (await action('keep', conflict)).run()
    expect(kept.status).toBe(200)
    pause.release()
    await importing

    // The kept conflict stays kept; Wörter's newer change is a new conflict, and the word is flagged.
    const conflicts = await conflictsOf('Keepwhile|noun')
    expect(conflicts).toEqual([
      expect.objectContaining({ id: conflict.id, resolvedBy: editor.id, status: 'kept' }),
      expect.objectContaining({ status: 'open' }),
    ])
    expect(conflicts[1].incomingFingerprint).not.toBe(conflict.incomingFingerprint)
    expect(await latest(id)).toMatchObject({ edited: true, openImportConflict: true })
    void changed
  }, 60_000)

  test('keep mine while an import runs with the same values: nothing is reopened', async () => {
    const { changed, conflict, id } = await conflicted('Keepsame')

    const pause = pauseAfterFind(importReadsOpenWordConflicts)
    const importing = loadBundle(payload, preparedBundle({ words: [changed] }))
    await pause.reached
    expect((await (await action('keep', conflict)).run()).status).toBe(200)
    pause.release()
    await importing

    expect(await conflictsOf('Keepsame|noun')).toEqual([
      expect.objectContaining({ id: conflict.id, resolvedBy: editor.id, status: 'kept' }),
    ])
    expect(await latest(id)).toMatchObject({ edited: true, openImportConflict: false })
  }, 60_000)

  test("take Wörter's version while an import runs with newer values: the import updates the word as any unedited one", async () => {
    const { conflict, id } = await conflicted('Takewhile')
    const newer = word('Takewhile', { englishTerms: ['man', 'husband', 'guy', 'fellow'], rank: 83 })

    const pause = pauseAfterFind(importReadsOpenWordConflicts)
    const importing = loadBundle(payload, preparedBundle({ words: [newer] }))
    await pause.reached
    expect((await (await action('take', conflict)).run()).status).toBe(200)
    pause.release()
    await importing

    expect(await conflictsOf('Takewhile|noun')).toEqual([
      expect.objectContaining({ id: conflict.id, resolvedBy: editor.id, status: 'taken' }),
    ])
    expect(await latest(id)).toMatchObject({ edited: false, openImportConflict: false, rank: 83 })
  }, 60_000)

  test('an import that brings newer values while keep mine waits: the keep is refused, the conflict stays open', async () => {
    const { conflict, id } = await conflicted('Importfirst')
    const newer = word('Importfirst', { englishTerms: ['man', 'husband', 'guy', 'fellow'], rank: 83 })

    // The action has read the conflict (with the values the editor saw) ...
    const keep = await action('keep', conflict)
    const pause = pauseAfterFind((args) => args.collection === 'import-conflicts' && args.req === keep.req)
    const keeping = keep.run()
    await pause.reached
    // ... when the import brings newer values.
    const importing = loadBundle(payload, preparedBundle({ words: [newer] }))
    await waitingOrDone(importing)
    pause.release()
    const response = await keeping
    await importing

    expect(response.status).toBe(409)
    const conflicts = await conflictsOf('Importfirst|noun')
    expect(conflicts).toEqual([expect.objectContaining({ id: conflict.id, resolvedBy: null, status: 'open' })])
    expect(conflicts[0].incomingFingerprint).not.toBe(conflict.incomingFingerprint)
    expect(await latest(id)).toMatchObject({ edited: true, openImportConflict: true })
  }, 60_000)

  test("an editor's draft saved while take writes: the public word stays published", async () => {
    const { conflict, id } = await conflicted('Draftrace')

    // Take has read the word (published) ...
    const take = await action('take', conflict)
    const pause = pauseAfterFind((args) => args.collection === 'words' && args.draft === true && args.req === take.req)
    const taking = take.run()
    await pause.reached
    // ... when the editor saves a draft.
    const saving = payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'পুরুষ (draft)' }] } } as never,
      draft: true,
      id,
      overrideAccess: true,
    })
    await waitingOrDone(saving)
    pause.release()
    expect((await taking).status).toBe(200)
    await saving

    const published = await latest(id, false)
    expect(published).toMatchObject({ _status: 'published', rank: 82 })
    expect(JSON.stringify(published.bangla)).not.toContain('(draft)')
    // The editor's draft is on top, and its bookkeeping agrees with the taken conflict.
    expect(await latest(id)).toMatchObject({ _status: 'draft', openImportConflict: false })
    expect(await conflictsOf('Draftrace|noun')).toEqual([expect.objectContaining({ status: 'taken' })])
  }, 60_000)

  test('a save that read the word before take wrote: the last writer wins, and the word is saved as edited', async () => {
    const { conflict, id } = await conflicted('Lastwriter')
    const before = await latest(id)

    // Take has read the word under its lock ...
    const take = await action('take', conflict)
    const pause = pauseAfterFind((args) => args.collection === 'words' && args.draft === true && args.req === take.req)
    const taking = take.run()
    await pause.reached
    // ... when an unrelated save starts from the word as it was, and waits for the lock.
    const saving = payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'পুরুষ (later)' }] } } as never,
      id,
      overrideAccess: true,
    })
    await waitingOrDone(saving)
    pause.release()
    expect((await taking).status).toBe(200)
    await saving

    // The save carries the content it read, as a form opened before the take would.
    // Its bookkeeping is the take's, so the word does not hold the accepted values:
    // it is edited, the import leaves it alone, and the editors' filter shows it.
    const after = await latest(id)
    expect(after).toMatchObject({ edited: true, importFingerprint: conflict.incomingFingerprint, openImportConflict: false })
    expect(after.importFingerprint).not.toBe(before.importFingerprint)
    expect(await conflictsOf('Lastwriter|noun')).toEqual([expect.objectContaining({ status: 'taken' })])
  }, 60_000)
})
