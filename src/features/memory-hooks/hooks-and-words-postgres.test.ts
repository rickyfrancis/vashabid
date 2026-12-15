// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { PreparedWord } from '@/lib/worter-import/bundle'
import { loadBundle } from '@/lib/worter-import/load'
import { preparedBundle } from '@/lib/worter-import/test-support/prepared-bundle'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { noWordMeasures } from '@/lib/worter-import/word-measures'
import type { PayloadRetiredWords } from '@/features/learning/retired-words-repository'

/**
 * Memory hooks (#86) while their words change: a Wörter import updates or
 * archives the word, or a learner moves a retired word to its successor. On
 * a real Postgres, whose database is the test's own and dropped after.
 */
const url = process.env.DATABASE_URL

const strand: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['beach'],
  gender: 'der',
  headword: 'der Strand',
  importKey: 'Strand|noun',
  lemma: 'Strand',
  measures: noWordMeasures,
  rank: 81,
  slug: 'der-strand',
  usageLabels: [],
  wordType: 'noun',
}
const gut: PreparedWord = { ...strand, gender: null, headword: 'gut', importKey: 'gut|adverb', lemma: 'gut', rank: 5, slug: 'gut', wordType: 'adverb' }

describe.skipIf(!url)('memory hooks while their words change (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('hooks86w'))
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const wordId = async (importKey: string) => {
    const { docs } = await payload.find({
      collection: 'words',
      depth: 0,
      overrideAccess: true,
      where: { importKey: { equals: importKey } },
    })
    return docs[0].id
  }

  test("a Wörter import updates and archives a word with an editors' hook: no conflict, the hook as it was", async () => {
    await loadBundle(payload, preparedBundle({ words: [strand, gut] }))
    const word = await wordId(strand.importKey)
    const { id } = await payload.create({
      collection: 'memory-hooks',
      data: { _status: 'published', english: { keyword: 'strand', scene: 'A strand of seaweed on the beach.' }, word },
      overrideAccess: true,
    })
    const hook = () => payload.findByID({ collection: 'memory-hooks', depth: 0, id, overrideAccess: true })
    const before = await hook()

    await loadBundle(payload, preparedBundle({ words: [{ ...strand, englishTerms: ['beach', 'shore'], rank: 82 }, gut] }))

    const updated = await payload.findByID({ collection: 'words', id: word, overrideAccess: true })
    expect(updated.rank).toBe(82)
    expect(updated.english?.meanings?.map(({ meaning }) => meaning)).toEqual(['beach', 'shore'])
    expect((await payload.count({ collection: 'import-conflicts', overrideAccess: true })).totalDocs).toBe(0)
    expect(await hook()).toEqual(before)

    await loadBundle(payload, preparedBundle({ words: [gut] }))

    expect(await payload.findByID({ collection: 'words', id: word, overrideAccess: true })).toMatchObject({ lifecycleStatus: 'archived' })
    expect((await payload.count({ collection: 'import-conflicts', overrideAccess: true })).totalDocs).toBe(0)
    expect(await hook()).toEqual(before)
  })

  describe("moving a retired word's cards to its successor", () => {
    let retiredWords: typeof PayloadRetiredWords
    let made = 0

    beforeAll(async () => {
      // Imported once the database is this test's own: the module reads the Payload config.
      ;({ PayloadRetiredWords: retiredWords } = await import('@/features/learning/retired-words-repository'))
    })

    async function newWord(): Promise<number> {
      made += 1
      const { id } = await payload.create({
        collection: 'words',
        data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: 'good' }] }, headword: `gut ${made}`, lemma: 'gut', slug: `gut-${made}`, wordType: 'adjective' } as never,
        overrideAccess: true,
      })
      return Number(id)
    }

    async function newLearner() {
      made += 1
      const { id } = await payload.create({
        collection: 'users',
        data: { accountStatus: 'active', displayName: 'Mover', email: `mover-${made}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
        overrideAccess: true,
      })
      return { accountStatus: 'active', collection: 'users', id: Number(id), role: 'learner' }
    }

    const addWord = (learner: number, word: number, retired = false) =>
      payload.create({
        collection: 'vocabulary',
        data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner, retired, word } as never,
        overrideAccess: true,
      })
    const addHook = (learner: number, word: number, keyword: string) =>
      payload.create({
        collection: 'learner-hooks',
        data: { keepEditorsImage: true, keyword, learner, scene: 'A scene.', word } as never,
        overrideAccess: true,
      })
    const hooksOf = async (learner: number) => {
      const { docs } = await payload.find({
        collection: 'learner-hooks',
        depth: 0,
        overrideAccess: true,
        sort: 'id',
        where: { learner: { equals: learner } },
      })
      return docs.map(({ keepEditorsImage, keyword, scene, word }) => ({ keepEditorsImage, keyword, scene, word }))
    }
    const move = (user: { id: number }, from: number, to: number) =>
      new retiredWords(user, async () => payload).moveToSuccessor(user.id, { cardTypes: ['meaning'], from, to })

    test("takes the learner's hook along; nobody else's", async () => {
      const [from, to, user, other] = [await newWord(), await newWord(), await newLearner(), await newLearner()]
      for (const { id } of [user, other]) {
        await addWord(id, from, true)
        await addHook(id, from, 'goot')
      }

      expect(await move(user, from, to)).toBe(true)

      expect(await hooksOf(user.id)).toEqual([{ keepEditorsImage: true, keyword: 'goot', scene: 'A scene.', word: to }])
      expect(await hooksOf(other.id)).toMatchObject([{ word: from }])
    })

    test('keeps both hooks where they are when the successor already has one', async () => {
      const [from, to, user] = [await newWord(), await newWord(), await newLearner()]
      await addWord(user.id, from, true)
      await addWord(user.id, to)
      await addHook(user.id, from, 'goot')
      await addHook(user.id, to, 'goods')

      expect(await move(user, from, to)).toBe(true)

      expect(await hooksOf(user.id)).toMatchObject([
        { keyword: 'goot', word: from },
        { keyword: 'goods', word: to },
      ])
    })

    test('moves no hook when the word is not retired (a double submit)', async () => {
      const [from, to, user] = [await newWord(), await newWord(), await newLearner()]
      await addWord(user.id, from)
      await addHook(user.id, from, 'goot')

      expect(await move(user, from, to)).toBe(false)

      expect(await hooksOf(user.id)).toMatchObject([{ word: from }])
    })
  })
})
