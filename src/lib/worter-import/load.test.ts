// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { loadBundle } from './load'

const sein: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['be', 'exist'],
  gender: null,
  headword: 'sein',
  importKey: 'sein|verb',
  lemma: 'sein',
  rank: 2,
  slug: 'sein',
  usageLabels: ['colloquial'],
  wordType: 'verb',
}
const mann: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['man', 'husband'],
  gender: 'der',
  headword: 'der Mann',
  importKey: 'Mann|noun',
  lemma: 'Mann',
  rank: 81,
  slug: 'der-mann',
  usageLabels: [],
  wordType: 'noun',
}
const euch: PreparedWord = {
  batch: 2,
  cefrEstimated: true,
  cefrLevel: 'A1',
  englishTerms: [],
  gender: null,
  headword: 'euch',
  importKey: 'euch|pronoun',
  lemma: 'euch',
  rank: 101,
  slug: 'euch',
  usageLabels: [],
  wordType: 'pronoun',
}

function bundleOf(words: PreparedWord[]): PreparedBundle {
  return {
    collections: { words },
    manifest: {
      counts: { words: words.length },
      sourceSha256: 'c'.repeat(64),
      worterVersion: 'db-test',
    },
  }
}

/** A clock that moves 250 ms per reading. */
function steppingClock(start = Date.parse('2026-11-28T10:00:00.000Z')) {
  let readings = 0
  return () => new Date(start + 250 * readings++)
}

describe('load: first import of words', () => {
  test('creates each word published, as reviewed, with its identity fields', async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })

    const words = fake.docs('words')
    expect(words).toHaveLength(3)
    expect(words.find((word) => word.importKey === 'Mann|noun')).toMatchObject({
      _status: 'published',
      batch: 1,
      cefrEstimated: false,
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'man' }, { meaning: 'husband' }] },
      gender: 'der',
      generateSlug: false,
      headword: 'der Mann',
      lemma: 'Mann',
      lifecycleStatus: 'active',
      rank: 81,
      review: { englishReviewed: true, germanReviewed: true },
      slug: 'der-mann',
      usageLabels: [],
      wordType: 'noun',
    })
    expect(words.find((word) => word.importKey === 'euch|pronoun')).toMatchObject({
      cefrEstimated: true,
      english: { meanings: [] },
    })
  })

  test('writes through the Local API as the import: published, access overridden, import hooks flagged', async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(fake.spies.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'words',
        context: expect.objectContaining({ worterImport: true }),
        draft: false,
        overrideAccess: true,
      }),
    )
  })
})

describe('load: the import run', () => {
  test('records the Wörter version, the times, the duration and the counts per collection', async () => {
    const fake = createFakePayload()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann, euch]), {
      now: steppingClock(),
    })

    const [stored] = fake.docs('import-runs')
    expect(stored).toMatchObject({
      counts: [
        {
          archived: 0,
          collection: 'words',
          conflicts: 0,
          created: 3,
          inBundle: 3,
          untouched: 0,
          updated: 0,
        },
      ],
      durationMs: 250,
      finishedAt: '2026-11-28T10:00:00.250Z',
      sourceSha256: 'c'.repeat(64),
      startedAt: '2026-11-28T10:00:00.000Z',
      worterVersion: 'db-test',
    })
    expect(importRun.id).toBe(stored.id)
    expect(fake.spies.create).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'import-runs', overrideAccess: true }),
    )
  })
})

describe('load: repeat import and history', () => {
  test('a second load of the same bundle changes nothing and counts every word untouched', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    fake.spies.create.mockClear()

    const { importKeyIDs } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(fake.docs('words')).toHaveLength(2)
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.spies.create).toHaveBeenCalledTimes(1) // the import run only
    expect(fake.docs('import-runs')[1].counts).toEqual([
      expect.objectContaining({ created: 0, inBundle: 2, untouched: 2 }),
    ])
    expect([...importKeyIDs.words.keys()].sort()).toEqual(['Mann|noun', 'sein|verb'])
  })

  test('the first import writes each word once and never updates it, so no history rows', async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })

    const wordCreates = fake.spies.create.mock.calls.filter(
      ([args]) => args.collection === 'words',
    )
    expect(wordCreates).toHaveLength(3)
    expect(fake.spies.update).not.toHaveBeenCalled()
  })
})

describe('load: count check', () => {
  test('stops when the stored words do not match the bundle', async () => {
    const fake = createFakePayload()
    // A write that reports success but stores nothing.
    fake.spies.create.mockImplementation(async ({ data }) => ({ ...data, id: 1 }))

    await expect(
      loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() }),
    ).rejects.toThrow(/words: 2 in the bundle, 0 stored/)
  })
})

/** A fake whose words keep version rows and drafts, like Payload's. */
function versionedFake(initial: Parameters<typeof createFakePayload>[0] = {}) {
  return createFakePayload(initial, { versioned: ['words'] })
}

function storedWord(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const word = fake.docs('words').find((doc) => doc.importKey === importKey)
  if (!word) throw new Error(`No stored word ${importKey}`)
  return word
}

describe('load: fingerprints', () => {
  test('the first import stores a fingerprint of the values it wrote on each word, unedited', async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })

    const word = storedWord(fake, 'sein|verb')
    expect(word.importFingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(word.importFingerprint).not.toBe(storedWord(fake, 'Mann|noun').importFingerprint)
    expect(word).toMatchObject({ archivedByImport: false, edited: false, openImportConflict: false })
    expect(fake.versions('words')).toHaveLength(2)
  })
})

describe('load: update rules', () => {
  test('an unedited word Wörter changed is updated, with a version row and a fresh fingerprint', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const before = storedWord(fake, 'Mann|noun')
    // Vashabid-only content an editor added and published: not imported.
    await fake.payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'পুরুষ' }] } },
      id: before.id,
    })

    const changedMann: PreparedWord = {
      ...mann,
      englishTerms: ['man', 'husband', 'guy'],
      headword: 'der Mann (changed)',
      rank: 82,
      slug: 'der-mann-changed',
    }
    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, changedMann]), {
      now: steppingClock(),
    })

    const after = storedWord(fake, 'Mann|noun')
    expect(after).toMatchObject({
      bangla: { meanings: [{ meaning: 'পুরুষ' }] },
      edited: false,
      english: { meanings: [{ meaning: 'man' }, { meaning: 'husband' }, { meaning: 'guy' }] },
      headword: 'der Mann (changed)',
      rank: 82,
      slug: 'der-mann', // a slug, once assigned, is locked
    })
    expect(after.importFingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(after.importFingerprint).not.toBe(before.importFingerprint)
    const mannVersions = fake.versions('words').filter((v) => v.parent === before.id)
    expect(mannVersions).toHaveLength(3) // created, the editor's save, the import's update
    expect(mannVersions.at(-1)?.version).toMatchObject({ _status: 'published', rank: 82 })
    expect(fake.spies.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'words',
        context: expect.objectContaining({ worterImport: true }),
        draft: false,
        id: before.id,
        overrideAccess: true,
      }),
    )
    expect(importRun.counts).toEqual([
      expect.objectContaining({ conflicts: 0, created: 0, inBundle: 2, untouched: 1, updated: 1 }),
    ])
  })
})

describe('load: words read back from Postgres', () => {
  test('a word as Postgres returns it (row ids, other key order, empty groups) is unedited and untouched', async () => {
    const written = versionedFake()
    await loadBundle(written.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const readBack = written.docs('words').map((doc) => {
      const meanings = (doc.english as { meanings: { meaning: string }[] }).meanings
      const reversed = Object.fromEntries(Object.entries(doc).reverse())
      return {
        ...reversed,
        english: {
          commonMistakes: [],
          explanation: null,
          meanings: meanings.map((row, index) => ({ id: `row-${index}`, meaning: row.meaning })),
        },
        gender: doc.gender ?? null,
        id: doc.id,
        pluralForm: null,
      }
    })
    const fake = versionedFake({ words: readBack })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(importRun.counts).toEqual([
      expect.objectContaining({ inBundle: 2, untouched: 2, updated: 0 }),
    ])
  })
})
