// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { MemoryHookService } from './service'
import type { HookWord } from './types'

/**
 * Memory hooks read and written through the Local API as the site does, on
 * a real Postgres whose database is the test's own and dropped after.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('memory hooks in Payload (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let directory: string
  const mediaDirBefore = process.env.MEDIA_DIR
  let image: { filename?: null | string; id: number }
  let made = 0

  async function newWord(): Promise<HookWord & { slug: string }> {
    made += 1
    const slug = `strand-${made}`
    const { id } = await payload.create({
      collection: 'words',
      data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: 'beach' }] }, gender: 'der', headword: `der Strand ${made}`, lemma: `Strand ${made}`, slug, wordType: 'noun' } as never,
      overrideAccess: true,
    })
    return { gender: 'der', id: Number(id), pluralOnly: false, slug, wordType: 'noun' }
  }

  async function newLearner() {
    made += 1
    const { id } = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Hook Learner', email: `hooks-${made}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    return { accountStatus: 'active', collection: 'users', id: Number(id), role: 'learner' }
  }

  const addToVocabulary = (learner: { id: number }, word: HookWord) =>
    payload.create({
      collection: 'vocabulary',
      data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner: learner.id, word: word.id } as never,
      overrideAccess: true,
    })

  const editorsHook = (word: HookWord, data: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'memory-hooks',
      data: {
        _status: 'published',
        bangla: { keyword: 'স্ট্র্যান্ড' },
        english: { keyword: 'strand', scene: 'A strand of seaweed.' },
        image: image.id,
        word: word.id,
        ...data,
      } as never,
      overrideAccess: true,
    })

  async function serviceFor(user: { id: number } | null) {
    // Imported once the database is this test's own: the module reads the Payload config.
    const { PayloadMemoryHooks } = await import('./repository')
    return new MemoryHookService(new PayloadMemoryHooks(user, async () => payload))
  }

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'vashabid-hooks-'))
    process.env.MEDIA_DIR = directory
    ;({ close, payload } = await realPayload('hooks86r'))
    const data = await sharp({ create: { background: '#c33', channels: 3, height: 4, width: 6 } }).png().toBuffer()
    image = await payload.create({
      collection: 'media',
      data: { alt: 'A long beach', source: { attribution: 'Maria Beispiel', licenseName: 'CC0 1.0' } },
      file: { data, mimetype: 'image/png', name: 'beach.png', size: data.length },
      overrideAccess: true,
    })
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    if (directory) await rm(directory, { force: true, recursive: true })
  }, 60_000)

  test("shows published editors' hooks with their image and credit; Bangla once reviewed; no drafts", async () => {
    const [reviewed, unreviewed, draft] = [await newWord(), await newWord(), await newWord()]
    await editorsHook(reviewed, { review: { banglaReviewed: true } })
    await editorsHook(unreviewed)
    await editorsHook(draft, { _status: 'draft' })

    const hooks = await (await serviceFor(null)).forWords([reviewed, unreviewed, draft], null, { genderImages: false })

    const english = { keyword: 'strand', scene: 'A strand of seaweed.' }
    const shownImage = {
      alt: 'A long beach',
      credit: { attribution: 'Maria Beispiel', licenseName: 'CC0 1.0', licenseUrl: null, sourceUrl: null },
      height: 4,
      src: '/api/media/file/beach.png',
      width: 6,
    }
    expect(hooks.get(String(reviewed.id))!.shown).toEqual({
      bangla: { keyword: 'স্ট্র্যান্ড', scene: null },
      english,
      image: shownImage,
      kind: 'editors',
    })
    expect(hooks.get(String(unreviewed.id))!.shown).toEqual({ bangla: null, english, image: shownImage, kind: 'editors' })
    expect(hooks.get(String(draft.id))!.shown).toBeNull()
  })

  test('a learner adds, changes and removes a hook; another learner never gets it', async () => {
    const [word, maria, rahim] = [await newWord(), await newLearner(), await newLearner()]
    await addToVocabulary(maria, word)
    await addToVocabulary(rahim, word)
    const service = await serviceFor(maria)
    const own = async (user: { id: number }) =>
      (await (await serviceFor(user)).forWords([word], user, { genderImages: false })).get(String(word.id))!.own

    expect(await service.save({ keyword: 'strand', scene: 'one', slug: word.slug }, maria)).toEqual({ status: 'saved' })
    expect(await own(maria)).toEqual({ keepEditorsImage: false, keyword: 'strand', scene: 'one' })
    expect(await service.save({ keepEditorsImage: true, keyword: 'stranded', slug: word.slug }, maria)).toEqual({ status: 'saved' })
    expect(await own(maria)).toEqual({ keepEditorsImage: true, keyword: 'stranded', scene: null })
    expect(await own(rahim)).toBeNull()

    expect(await service.remove({ slug: word.slug }, maria)).toEqual({ status: 'removed' })
    expect(await own(maria)).toBeNull()
  })

  test('two saves at once (a double submit) leave one hook', async () => {
    const [word, maria] = [await newWord(), await newLearner()]
    await addToVocabulary(maria, word)
    const service = await serviceFor(maria)

    const saves = ['one', 'two', 'three'].map((scene) => service.save({ keyword: 'strand', scene, slug: word.slug }, maria))

    expect(await Promise.all(saves)).toEqual([{ status: 'saved' }, { status: 'saved' }, { status: 'saved' }])
    const { totalDocs } = await payload.count({ collection: 'learner-hooks', overrideAccess: true, where: { word: { equals: word.id } } })
    expect(totalDocs).toBe(1)
  })

  test('refuses a word outside the vocabulary and another learner’s hooks', async () => {
    const [word, maria, rahim] = [await newWord(), await newLearner(), await newLearner()]
    const service = await serviceFor(maria)

    expect(await service.save({ keyword: 'strand', slug: word.slug }, maria)).toEqual({ status: 'not-in-vocabulary' })
    await expect(service.forWords([word], rahim, { genderImages: false })).rejects.toThrow('another learner')
  })

  test('reads the hooks of many words in as many queries as of one', async () => {
    const maria = await newLearner()
    const words = []
    for (let count = 0; count < 12; count += 1) {
      const word = await newWord()
      words.push(word)
      await editorsHook(word)
      await addToVocabulary(maria, word)
      await payload.create({ collection: 'learner-hooks', data: { keyword: 'k', learner: maria.id, word: word.id } as never, overrideAccess: true })
    }
    const service = await serviceFor(maria)
    const pool = (payload.db as unknown as { pool: { query: (...args: unknown[]) => unknown } }).pool
    const query = vi.spyOn(pool, 'query')
    const queriesFor = async (some: HookWord[]) => {
      query.mockClear()
      await service.forWords(some, maria, { genderImages: true })
      return query.mock.calls.length
    }

    const forOne = await queriesFor(words.slice(0, 1))
    expect(forOne).toBeGreaterThan(0)
    expect(forOne).toBeLessThanOrEqual(5)
    expect(await queriesFor(words)).toBe(forOne)
  })
})
