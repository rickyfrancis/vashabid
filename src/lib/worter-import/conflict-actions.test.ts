// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { resolveImportConflict } from './conflict-actions'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import type { PreparedTopicTag } from './topic-tags'
import { noWordMeasures } from './word-measures'

const mann: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['man', 'husband'],
  gender: 'der',
  headword: 'der Mann',
  importKey: 'Mann|noun',
  lemma: 'Mann',
  measures: noWordMeasures,
  rank: 81,
  slug: 'der-mann',
  usageLabels: [],
  wordType: 'noun',
}
const changedMann: PreparedWord = { ...mann, englishTerms: ['man', 'husband', 'guy'], rank: 82 }

const editor = { accountStatus: 'active', collection: 'users', id: 7, role: 'editor' } as const
const now = () => new Date('2026-12-11T09:00:00.000Z')

function wordsBundle(words: PreparedWord[]) {
  return preparedBundle({ words })
}

function wordCounts(counts: unknown) {
  return ((counts ?? []) as { collection: string }[]).filter((count) => count.collection === 'words')
}

function storedWord(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const word = fake.docs('words').find((doc) => doc.importKey === importKey)
  if (!word) throw new Error(`No stored word ${importKey}`)
  return word
}

/** First import, an editor changes Mann's English terms, then Wörter changes Mann: an open conflict. */
async function conflictedMann() {
  const fake = createFakePayload({}, { versioned: ['words'] })
  await loadBundle(fake.payload, wordsBundle([mann]))
  const id = storedWord(fake, 'Mann|noun').id
  await fake.payload.update({
    collection: 'words',
    data: { english: { meanings: [{ meaning: 'man (adult male)' }] }, edited: true },
    id,
  })
  await loadBundle(fake.payload, wordsBundle([changedMann]))
  const [conflict] = fake.docs('import-conflicts')
  return { conflict, fake, id }
}

describe("conflict actions: take Wörter's version", () => {
  test('applies the incoming values as a new version, refreshes the fingerprint and closes the conflict', async () => {
    const { conflict, fake, id } = await conflictedMann()
    const editorsVersions = fake.versions('words').filter((version) => version.parent === id).length

    await resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user: editor })

    const word = storedWord(fake, 'Mann|noun')
    expect(word).toMatchObject({
      _status: 'published',
      edited: false,
      english: { meanings: [{ meaning: 'man' }, { meaning: 'husband' }, { meaning: 'guy' }] },
      importFingerprint: conflict.incomingFingerprint,
      openImportConflict: false,
      rank: 82,
    })
    // The editor's version stays in the history, before the one the action wrote.
    const versions = fake.versions('words').filter((version) => version.parent === id)
    expect(versions).toHaveLength(editorsVersions + 1)
    expect(versions.at(-2)?.version).toMatchObject({
      english: { meanings: [{ meaning: 'man (adult male)' }] },
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        id: conflict.id,
        resolvedAt: '2026-12-11T09:00:00.000Z',
        resolvedBy: editor.id,
        status: 'taken',
      }),
    ])
  })

  test('leaves the document as a fresh import would: the same import again leaves it untouched', async () => {
    const { conflict, fake } = await conflictedMann()
    await resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user: editor })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, wordsBundle([changedMann]))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 0, untouched: 1, updated: 0 })])
  })
})

describe('conflict actions: keep mine', () => {
  test("keeps the editor's document, still edited, and closes the conflict", async () => {
    const { conflict, fake } = await conflictedMann()

    await resolveImportConflict(fake.payload, { action: 'keep', conflict: conflict.id, now, user: editor })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      edited: true,
      english: { meanings: [{ meaning: 'man (adult male)' }] },
      importFingerprint: conflict.incomingFingerprint,
      openImportConflict: false,
      rank: 81,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({ resolvedBy: editor.id, status: 'kept' }),
    ])
  })

  test('the same import again raises no conflict; a later Wörter change raises a new one', async () => {
    const { conflict, fake } = await conflictedMann()
    await resolveImportConflict(fake.payload, { action: 'keep', conflict: conflict.id, now, user: editor })
    fake.spies.update.mockClear()

    const again = await loadBundle(fake.payload, wordsBundle([changedMann]))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(wordCounts(again.importRun.counts)).toEqual([expect.objectContaining({ conflicts: 0, untouched: 1 })])
    expect(fake.docs('import-conflicts').filter((doc) => doc.status === 'open')).toEqual([])

    const later = await loadBundle(fake.payload, wordsBundle([{ ...changedMann, rank: 90 }]))

    expect(wordCounts(later.importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1 })])
    expect(fake.docs('import-conflicts').filter((doc) => doc.status === 'open')).toEqual([
      expect.objectContaining({ incomingValues: expect.objectContaining({ rank: 90 }) }),
    ])
    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      english: { meanings: [{ meaning: 'man (adult male)' }] },
      openImportConflict: true,
    })
  })
})

describe('conflict actions: who and when they are refused', () => {
  test.each([
    ['a learner', { ...editor, role: 'learner' }],
    ['a visitor', null],
    ['a suspended editor', { ...editor, accountStatus: 'suspended' }],
  ])('%s is refused (403) and nothing changes', async (_who, user) => {
    const { conflict, fake } = await conflictedMann()
    fake.spies.update.mockClear()

    await expect(
      resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user }),
    ).rejects.toMatchObject({ status: 403 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('an admin may act too', async () => {
    const { conflict, fake } = await conflictedMann()

    await resolveImportConflict(fake.payload, {
      action: 'keep',
      conflict: conflict.id,
      now,
      user: { ...editor, role: 'admin' },
    })

    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ status: 'kept' })])
  })

  test.each(['taken', 'kept', 'withdrawn'])('a conflict already %s is refused (409) with a clear message', async (status) => {
    const { conflict, fake } = await conflictedMann()
    await fake.payload.update({ collection: 'import-conflicts', data: { status }, id: conflict.id })
    fake.spies.update.mockClear()

    await expect(
      resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user: editor }),
    ).rejects.toMatchObject({ message: expect.stringContaining(`${status}, no longer open`), status: 409 })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ openImportConflict: true, rank: 81 })
  })

  test('an unknown conflict is refused (404)', async () => {
    const { fake } = await conflictedMann()

    await expect(
      resolveImportConflict(fake.payload, { action: 'keep', conflict: 999_999, now, user: editor }),
    ).rejects.toMatchObject({ status: 404 })
  })
})

describe('conflict actions: a document with an unpublished draft', () => {
  test("take writes Wörter's values onto the draft and publishes nothing", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(fake.payload, wordsBundle([mann]))
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'পুরুষ' }] } },
      draft: true,
      id,
    })
    await loadBundle(fake.payload, wordsBundle([changedMann]))
    const [conflict] = fake.docs('import-conflicts')

    await resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user: editor })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ _status: 'published', rank: 81 })
    const latest = fake.versions('words').filter((version) => version.parent === id).at(-1)?.version
    expect(latest).toMatchObject({
      _status: 'draft',
      bangla: { meanings: [{ meaning: 'পুরুষ' }] },
      importFingerprint: conflict.incomingFingerprint,
      openImportConflict: false,
      rank: 82,
    })
  })
})

describe('conflict actions: a topic tag adopted by name (live: Essen und Trinken)', () => {
  const food: PreparedTopicTag = {
    englishDescription: 'food, drinks, meals, cooking, tableware',
    englishName: 'Food & drink',
    importKey: 'food',
    name: 'Essen & Trinken',
    slug: 'essen-trinken',
    sortOrder: 4,
  }

  /** A hand-made tag the import adopts by its German name: no fingerprint, other values, so a conflict. */
  async function conflictedTag() {
    const fake = createFakePayload(
      {
        'topic-tags': [
          {
            _status: 'published',
            bangla: { description: 'খাবার, পানীয় ও খাওয়াদাওয়া সম্পর্কিত শব্দভাণ্ডার।' },
            english: { description: 'Vocabulary for food, drinks, and eating.' },
            id: 2,
            lifecycleStatus: 'active',
            name: 'Essen und Trinken',
            slug: 'essen-und-trinken',
            sortOrder: 20,
          },
        ],
      },
      { versioned: ['topic-tags'] },
    )
    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food] }))
    const [conflict] = fake.docs('import-conflicts')
    expect(conflict).toMatchObject({ collection: 'topic-tags', document: { relationTo: 'topic-tags', value: 2 } })
    return { conflict, fake }
  }

  test("take: the tag gets Wörter's names, description and order, keeps its slug and Bangla, and a re-import leaves it", async () => {
    const { conflict, fake } = await conflictedTag()

    await resolveImportConflict(fake.payload, { action: 'take', conflict: conflict.id, now, user: editor })

    expect(fake.docs('topic-tags')[0]).toMatchObject({
      bangla: { description: 'খাবার, পানীয় ও খাওয়াদাওয়া সম্পর্কিত শব্দভাণ্ডার।' },
      edited: false,
      english: { description: food.englishDescription, name: food.englishName },
      name: 'Essen & Trinken',
      openImportConflict: false,
      slug: 'essen-und-trinken',
      sortOrder: 4,
    })
    fake.spies.update.mockClear()
    const { importRun } = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food] }))
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(importRun.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'topic-tags', conflicts: 0, untouched: 1 })]),
    )
  })

  test('keep: the tag stays hand-made; the same import raises nothing, a later change raises a new conflict', async () => {
    const { conflict, fake } = await conflictedTag()

    await resolveImportConflict(fake.payload, { action: 'keep', conflict: conflict.id, now, user: editor })

    expect(fake.docs('topic-tags')[0]).toMatchObject({ name: 'Essen und Trinken', sortOrder: 20 })
    const again = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food] }))
    expect(again.importRun.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'topic-tags', conflicts: 0, untouched: 1 })]),
    )
    const later = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [{ ...food, sortOrder: 5 }] }))
    expect(later.importRun.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'topic-tags', conflicts: 1 })]),
    )
    expect(fake.docs('import-conflicts').map((doc) => doc.status).sort()).toEqual(['kept', 'open'])
  })
})
