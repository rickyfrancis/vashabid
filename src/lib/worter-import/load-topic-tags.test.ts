// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import type { PreparedTopicTag } from './topic-tags'
import { noWordMeasures } from './word-measures'

const now = () => new Date('2026-12-10T10:00:00.000Z')

const food: PreparedTopicTag = {
  englishDescription: 'food, drinks, meals, cooking, tableware',
  englishName: 'Food & drink',
  importKey: 'food',
  name: 'Essen & Trinken',
  slug: 'essen-trinken',
  sortOrder: 4,
}
const feelings: PreparedTopicTag = {
  englishDescription: 'emotions, moods, personality',
  englishName: 'Feelings & character',
  importKey: 'feelings',
  name: 'Gefühle & Charakter',
  slug: 'gefuehle-charakter',
  sortOrder: 3,
}

/** The hand-made tags live has: none of them carries an import key; the migration made them active. */
function handMadeTags() {
  return [
    {
      _status: 'published',
      english: { description: 'Vocabulary for daily life and everyday activities.' },
      id: 1,
      lifecycleStatus: 'active',
      name: 'Alltag',
      slug: 'alltag',
      sortOrder: 10,
    },
    {
      _status: 'published',
      bangla: { description: 'খাবার, পানীয় ও খাওয়াদাওয়া সম্পর্কিত শব্দভাণ্ডার।' },
      english: { description: 'Vocabulary for food, drinks, and eating.' },
      id: 2,
      lifecycleStatus: 'active',
      name: '  essen  UND trinken ',
      parent: 1,
      slug: 'essen-und-trinken',
      sortOrder: 20,
    },
  ]
}

const angst: PreparedWord = {
  batch: 3,
  cefrEstimated: false,
  cefrLevel: 'A2',
  englishTerms: ['fear'],
  gender: 'die',
  headword: 'die Angst',
  importKey: 'Angst|noun',
  lemma: 'Angst',
  measures: noWordMeasures,
  rank: 232,
  slug: 'die-angst',
  topics: ['feelings', 'food'],
  usageLabels: [],
  wordType: 'noun',
}

function fakeWithHandMadeTags() {
  return createFakePayload({ 'topic-tags': handMadeTags() }, { versioned: ['topic-tags', 'words'] })
}

function tagCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'topic-tags')
}

describe('load: topic tags', () => {
  test("merges Wörter's topics into the topic tags by German name: a match adopts the topic id, the others become new tags", async () => {
    const fake = fakeWithHandMadeTags()

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food, feelings] }), { now })

    const tags = fake.docs('topic-tags')
    expect(tags).toHaveLength(3)
    // The hand-made tag without a match stays as it is.
    expect(tags.find((tag) => tag.id === 1)).toMatchObject({ name: 'Alltag', sortOrder: 10 })
    expect(tags.find((tag) => tag.id === 1)?.importKey ?? null).toBeNull()
    // The match keeps the editor's text and takes Wörter's topic id.
    expect(tags.find((tag) => tag.id === 2)).toMatchObject({
      english: { description: 'Vocabulary for food, drinks, and eating.' },
      importKey: 'food',
      name: '  essen  UND trinken ',
      parent: 1,
      slug: 'essen-und-trinken',
    })
    // The unmatched topic is a new imported tag, published as reviewed.
    expect(tags.find((tag) => tag.importKey === 'feelings')).toMatchObject({
      _status: 'published',
      edited: false,
      english: { description: 'emotions, moods, personality', name: 'Feelings & character' },
      lifecycleStatus: 'active',
      name: 'Gefühle & Charakter',
      review: { englishReviewed: true, germanReviewed: true },
      slug: 'gefuehle-charakter',
      sortOrder: 3,
    })
    expect(tagCounts(importRun)).toMatchObject({ conflicts: 1, created: 1, inBundle: 2, loaded: 2 })
  })

  test("a matched tag counts as an edited document: Wörter's other values become an import conflict", async () => {
    const fake = fakeWithHandMadeTags()

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food] }), { now })

    expect(fake.docs('topic-tags').find((tag) => tag.id === 2)).toMatchObject({ edited: true, openImportConflict: true })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        collection: 'topic-tags',
        importKey: 'food',
        incomingValues: expect.objectContaining({ name: 'Essen & Trinken', sortOrder: 4 }),
        status: 'open',
      }),
    ])
    expect(importRun.conflicts).toHaveLength(1)
  })

  test('a second import creates no tags and no second conflict', async () => {
    const fake = fakeWithHandMadeTags()
    const bundle = preparedBundle({ 'topic-tags': [food, feelings] })

    await loadBundle(fake.payload, bundle, { now })
    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(fake.docs('topic-tags')).toHaveLength(3)
    expect(fake.docs('import-conflicts')).toHaveLength(1)
    expect(tagCounts(importRun)).toMatchObject({ conflicts: 1, created: 0, untouched: 1, updated: 0 })
  })

  test("a matched tag whose text already is Wörter's is adopted unedited", async () => {
    const fake = createFakePayload(
      {
        'topic-tags': [
          {
            _status: 'published',
            english: { description: food.englishDescription, name: food.englishName },
            id: 7,
            name: 'Essen und Trinken',
            slug: 'essen-und-trinken',
            sortOrder: 4,
          },
        ],
      },
      { versioned: ['topic-tags'] },
    )

    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [{ ...food, name: 'Essen und Trinken' }] }), { now })

    expect(fake.docs('topic-tags')).toEqual([expect.objectContaining({ edited: false, id: 7, importKey: 'food' })])
    expect(fake.docs('import-conflicts')).toEqual([])
  })

  test("each word's topics go into its topic tags, the adopted tag included", async () => {
    const fake = fakeWithHandMadeTags()

    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food, feelings], words: [angst] }), { now })

    const feelingsID = fake.docs('topic-tags').find((tag) => tag.importKey === 'feelings')?.id
    expect(fake.docs('words')[0].topicTags).toEqual([feelingsID, 2])
  })

  test("a hand-made tag with an editor's unpublished draft is adopted on the draft: the import completes, the draft stays unpublished, a second import writes nothing", async () => {
    const fake = fakeWithHandMadeTags()
    // An editor's pending change to Essen und Trinken, not published yet.
    await fake.payload.update({
      collection: 'topic-tags',
      data: { english: { description: 'Food, drink and meals.' } },
      draft: true,
      id: 2,
    })
    const bundle = preparedBundle({ 'topic-tags': [food, feelings], words: [angst] })

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(importRun.status).toBe('succeeded')
    expect(fake.docs('words')).toHaveLength(1)
    // The published tag is as the editor last published it: the import published nothing.
    expect(fake.docs('topic-tags').find((tag) => tag.id === 2)).toMatchObject({
      english: { description: 'Vocabulary for food, drinks, and eating.' },
    })
    const { docs: latest } = await fake.payload.find({ collection: 'topic-tags', draft: true, pagination: false })
    expect(latest.find((tag) => tag.id === 2)).toMatchObject({
      _status: 'draft',
      edited: true,
      english: { description: 'Food, drink and meals.' },
      importKey: 'food',
    })

    fake.spies.create.mockClear()
    fake.spies.update.mockClear()
    const second = await loadBundle(fake.payload, bundle, { now })

    expect(second.importRun.status).toBe('succeeded')
    expect(tagCounts(second.importRun)).toMatchObject({ created: 0, updated: 0 })
    expect(fake.spies.update.mock.calls.filter(([args]) => (args as { collection: string }).collection === 'topic-tags')).toEqual([])
    expect(fake.docs('topic-tags')).toHaveLength(3)
  })

  test("a new topic whose slug an editor's tag of another name already holds (published or only on a draft) gets a free slug", async () => {
    const fake = createFakePayload(
      {
        'topic-tags': [
          ...handMadeTags(),
          { _status: 'published', id: 3, lifecycleStatus: 'active', name: 'Gefühle', slug: 'gefuehle-charakter' },
        ],
      },
      { versioned: ['topic-tags', 'words'] },
    )
    // An editor's new tag, never published: its slug lives only on the draft.
    await fake.payload.create({
      collection: 'topic-tags',
      data: { lifecycleStatus: 'active', name: 'Verwandtschaft', slug: 'familie-verwandte' },
      draft: true,
      overrideAccess: true,
    })
    const family: PreparedTopicTag = {
      englishDescription: 'family members and relatives',
      englishName: 'Family & relatives',
      importKey: 'family',
      name: 'Familie & Verwandte',
      slug: 'familie-verwandte',
      sortOrder: 5,
    }

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food, feelings, family] }), {
      now,
    })

    expect(importRun.status).toBe('succeeded')
    const created = await fake.payload.find({
      collection: 'topic-tags',
      draft: true,
      overrideAccess: true,
      pagination: false,
      where: { importKey: { in: ['feelings', 'family'] } },
    })
    expect(Object.fromEntries(created.docs.map((tag) => [tag.importKey, tag.slug]))).toEqual({
      family: 'familie-verwandte-2',
      feelings: 'gefuehle-charakter-2',
    })
    // The editor's tags keep theirs.
    const slugs = (
      await fake.payload.find({ collection: 'topic-tags', draft: true, overrideAccess: true, pagination: false })
    ).docs.map((tag) => tag.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(slugs).toEqual(expect.arrayContaining(['gefuehle-charakter', 'familie-verwandte']))
  })

  test('a full bundle without topics is refused while a tag adopted on a draft is the only imported one', async () => {
    const fake = fakeWithHandMadeTags()
    await fake.payload.update({
      collection: 'topic-tags',
      data: { english: { description: 'Food, drink and meals.' } },
      draft: true,
      id: 2,
    })
    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [food] }), { now })

    await expect(loadBundle(fake.payload, preparedBundle({}), { now })).rejects.toThrow(
      'topic-tags: the bundle is not a subset of Wörter but holds no topic-tags, and the database holds 1 imported topic-tags',
    )
  })
})
