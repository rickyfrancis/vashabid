// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { noWordMeasures } from './word-measures'
import type { PreparedBundle, PreparedWord } from './bundle'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const sein: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['be', 'exist'],
  gender: null,
  headword: 'sein',
  importKey: 'sein|verb',
  lemma: 'sein',
  measures: noWordMeasures,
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
  measures: noWordMeasures,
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
  measures: noWordMeasures,
  rank: 101,
  slug: 'euch',
  usageLabels: [],
  wordType: 'pronoun',
}

function bundleOf(words: PreparedWord[]): PreparedBundle {
  return preparedBundle({ words })
}

/** The words row of a run's counts per collection (other collections have their own tests). */
function wordCounts(counts: unknown): unknown[] {
  return ((counts ?? []) as { collection: string }[]).filter(
    (count) => count.collection === 'words',
  )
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
      counts: expect.arrayContaining([
        expect.objectContaining({
          archived: 0,
          collection: 'words',
          conflicts: 0,
          created: 3,
          inBundle: 3,
          untouched: 0,
          updated: 0,
        }),
      ]),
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

describe('load: durations per collection', () => {
  test('each counts row records how long its collection or global took to load', async () => {
    const fake = createFakePayload()
    // A clock that moves only while the database writes: 100 ms per word
    // created, 40 ms per global written.
    let elapsed = 0
    const create = fake.spies.create.getMockImplementation()!
    fake.spies.create.mockImplementation(async (args) => {
      if (args.collection === 'words') elapsed += 100
      return create(args)
    })
    const updateGlobal = fake.spies.updateGlobal.getMockImplementation()!
    fake.spies.updateGlobal.mockImplementation(async (args) => {
      elapsed += 40
      return updateGlobal(args)
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann, euch]), {
      clock: () => elapsed,
      now: steppingClock(),
    })

    const durations = Object.fromEntries(
      (importRun.counts ?? []).map((count) => [count.collection, count.durationMs]),
    )
    expect(durations).toMatchObject({ 'cefr-milestones': 40, words: 300 })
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
    expect(wordCounts(fake.docs('import-runs')[1].counts)).toEqual([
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

describe('load: memory over a whole vocabulary', () => {
  test('reads the stored words in full only a page at a time (250), so the whole vocabulary fits in memory', async () => {
    const words = Array.from({ length: 600 }, (_, index): PreparedWord => ({
      ...mann,
      headword: `der Mann${index}`,
      importKey: `Mann${index}|noun`,
      lemma: `Mann${index}`,
      rank: 1000 + index,
      slug: `der-mann${index}`,
    }))
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf(words), { now: steppingClock() })
    fake.spies.find.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundleOf(words), { now: steppingClock() })

    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ inBundle: 600, untouched: 600 })])
    const reads = await Promise.all(
      fake.spies.find.mock.calls
        .map(
          (call, index) =>
            [
              call[0] as { collection: string; draft?: boolean; limit?: number },
              fake.spies.find.mock.results[index].value,
            ] as const,
        )
        // The update rules' reads: the latest versions, unpaginated (the search index has its own pages).
        .filter(([args]) => args.collection === 'words' && args.draft === true && args.limit === undefined)
        .map(([, result]) => result as Promise<{ docs: Record<string, unknown>[] }>),
    )
    const fullReads = reads.filter((result) => result.docs.some((doc) => 'headword' in doc))
    expect(fullReads.length).toBeGreaterThan(0)
    for (const result of fullReads) expect(result.docs.length).toBeLessThanOrEqual(250)
  })
})

describe('load: count check', () => {
  test('the run records how many of the bundle rows are stored, next to the bundle count', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ archived: 1, inBundle: 2, loaded: 2, untouched: 2 }),
    ])
  })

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
    expect(wordCounts(importRun.counts)).toEqual([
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
    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ inBundle: 2, untouched: 2, updated: 0 }),
    ])
  })
})

describe('load: edited documents and import conflicts', () => {
  const changedMann: PreparedWord = { ...mann, englishTerms: ['man', 'husband', 'guy'], rank: 82 }

  /** First import, then an editor changes Mann's English terms and publishes. */
  async function importedThenEdited() {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({
      collection: 'words',
      data: { english: { meanings: [{ meaning: 'man (adult male)' }] } },
      id,
    })
    return { fake, id }
  }

  test('an edited word Wörter changed is left as it is and reported as an import conflict', async () => {
    const { fake, id } = await importedThenEdited()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, changedMann]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      english: { meanings: [{ meaning: 'man (adult male)' }] },
      openImportConflict: true,
      rank: 81,
    })
    const [conflict] = fake.docs('import-conflicts')
    expect(fake.docs('import-conflicts')).toHaveLength(1)
    expect(conflict).toMatchObject({
      collection: 'words',
      document: { relationTo: 'words', value: id },
      importKey: 'Mann|noun',
      incomingValues: {
        english: { meanings: [{ meaning: 'man' }, { meaning: 'husband' }, { meaning: 'guy' }] },
        rank: 82,
      },
      status: 'open',
      title: 'der Mann',
      worterVersion: 'db-test',
    })
    expect(conflict.incomingFingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ conflicts: 1, inBundle: 2, untouched: 1, updated: 0 }),
    ])
    expect(importRun.conflicts).toEqual([
      expect.objectContaining({
        collection: 'words',
        conflict: conflict.id,
        document: { relationTo: 'words', value: id },
        importKey: 'Mann|noun',
        title: 'der Mann',
      }),
    ])
  })

  test('a repeat import with the same incoming values keeps the one open conflict and writes nothing', async () => {
    const { fake } = await importedThenEdited()
    await loadBundle(fake.payload, bundleOf([sein, changedMann]), { now: steppingClock() })
    fake.spies.update.mockClear()
    fake.spies.create.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, changedMann]), {
      now: steppingClock(),
    })

    expect(fake.docs('import-conflicts')).toHaveLength(1)
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.spies.create).toHaveBeenCalledTimes(1) // the import run only
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1, untouched: 1 })])
    expect(importRun.conflicts).toHaveLength(1)
  })

  test('newer incoming values for an open conflict replace the stored ones on the same conflict', async () => {
    const { fake } = await importedThenEdited()
    await loadBundle(fake.payload, bundleOf([sein, changedMann]), { now: steppingClock() })
    const [first] = fake.docs('import-conflicts')

    await loadBundle(fake.payload, bundleOf([sein, { ...changedMann, rank: 90 }]), {
      now: steppingClock(),
    })

    const conflicts = fake.docs('import-conflicts')
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ id: first.id, incomingValues: { rank: 90 }, status: 'open' })
    expect(conflicts[0].incomingFingerprint).not.toBe(first.incomingFingerprint)
  })

  test('an edited word Wörter did not change is untouched, not a conflict', async () => {
    const { fake } = await importedThenEdited()
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      english: { meanings: [{ meaning: 'man (adult male)' }] },
    })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('import-conflicts')).toHaveLength(0)
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 0, untouched: 2 })])
    expect(importRun.conflicts).toEqual([])
  })
})

describe('load: unpublished drafts', () => {
  test('a word with an unpublished draft is edited: the draft stays a draft and nothing is published', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    // An editor's draft that touches only Vashabid's own Bangla support.
    await fake.payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'পুরুষ' }] } },
      draft: true,
      id,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    const published = storedWord(fake, 'Mann|noun')
    expect(published).toMatchObject({ _status: 'published', rank: 81 })
    expect(published).not.toHaveProperty('bangla')
    const latest = fake.versions('words').filter((v) => v.parent === id).at(-1)?.version
    expect(latest).toMatchObject({
      _status: 'draft',
      bangla: { meanings: [{ meaning: 'পুরুষ' }] },
      openImportConflict: true,
      rank: 81,
    })
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1, updated: 0 })])
  })
})

describe('load: archiving', () => {
  test('a word missing from the new Wörter version is archived, not deleted, and listed', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })
    const mannID = storedWord(fake, 'Mann|noun').id
    const euchID = storedWord(fake, 'euch|pronoun').id
    // An editor changed euch before Wörter dropped it.
    await fake.payload.update({
      collection: 'words',
      data: { headword: 'euch (edited)' },
      id: euchID,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), {
      now: steppingClock(),
    })

    expect(fake.spies.delete).not.toHaveBeenCalled()
    expect(fake.docs('words')).toHaveLength(3)
    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
    expect(storedWord(fake, 'euch|pronoun')).toMatchObject({
      archivedByImport: true,
      headword: 'euch (edited)',
      lifecycleStatus: 'archived',
    })
    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ archived: 2, inBundle: 1, untouched: 1 }),
    ])
    expect(importRun.archived).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          collection: 'words',
          document: { relationTo: 'words', value: mannID },
          edited: false,
          importKey: 'Mann|noun',
          title: 'der Mann',
        }),
        expect.objectContaining({
          document: { relationTo: 'words', value: euchID },
          edited: true,
          importKey: 'euch|pronoun',
          title: 'euch (edited)',
        }),
      ]),
    )
    expect(importRun.archived).toHaveLength(2)
  })

  test('an archived word stays archived without another write on the next import', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), {
      now: steppingClock(),
    })

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ archived: 0, untouched: 1 })])
    expect(importRun.archived).toEqual([])
  })

  test('a word an admin archived is not listed or rewritten when Wörter drops it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    await fake.payload.update({
      collection: 'words',
      data: { lifecycleStatus: 'archived' },
      id: storedWord(fake, 'Mann|noun').id,
    })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), {
      now: steppingClock(),
    })

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ archivedByImport: false })
    expect(importRun.archived).toEqual([])
  })
})

describe('load: a subset of Wörter (the seed fixture)', () => {
  test('archives nothing and leaves the words it does not hold as they are', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })
    const before = fake.docs('words').map((word) => structuredClone(word))
    fake.spies.update.mockClear()
    const subset = bundleOf([sein])
    subset.manifest.subset = true

    const { importRun } = await loadBundle(fake.payload, subset, { now: steppingClock() })

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('words')).toEqual(before)
    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ archived: 0, inBundle: 1, untouched: 1 }),
    ])
    expect(importRun.archived).toEqual([])
    expect(importRun.subset).toBe(true)
  })
})

describe('load: a full bundle without a collection the database holds', () => {
  test('is refused before any write, so it cannot archive every stored word; the run records the refusal', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    fake.spies.update.mockClear()

    await expect(loadBundle(fake.payload, bundleOf([]), { now: steppingClock() })).rejects.toThrow(
      'words: the bundle is not a subset of Wörter but holds no words, and the database holds 2 imported words',
    )

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('words').map((word) => word.lifecycleStatus)).toEqual(['active', 'active'])
    expect(fake.docs('import-runs').at(-1)).toMatchObject({ status: 'failed' })
  })

  test('a subset without words loads: it archives nothing', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const subset = bundleOf([])
    subset.manifest.subset = true

    const { importRun } = await loadBundle(fake.payload, subset, { now: steppingClock() })

    expect(importRun.status).toBe('succeeded')
    expect(fake.docs('words').map((word) => word.lifecycleStatus)).toEqual(['active', 'active'])
  })
})

describe('load: a large import run', () => {
  /** 20,001 imported words, as a large earlier Wörter version left them. */
  function manyImportedWords() {
    return Array.from({ length: 20_001 }, (_, index) => ({
      _status: 'published',
      archivedByImport: false,
      edited: false,
      headword: `Wort ${index}`,
      id: index + 1,
      importFingerprint: 'f'.repeat(64),
      importKey: `Wort${index}|noun`,
      lifecycleStatus: 'active',
      openImportConflict: false,
    }))
  }

  test('a load that archives 20,000+ documents records its run, with every archived document', async () => {
    const fake = createFakePayload({ words: manyImportedWords() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ archived: 20_001, created: 1, inBundle: 1 }),
    ])
    const [stored] = fake.docs('import-runs')
    expect(stored.archived).toHaveLength(20_001)
    expect((stored.archived as unknown[])[20_000]).toEqual({
      collection: 'words',
      document: { relationTo: 'words', value: 20_001 },
      edited: true,
      importKey: 'Wort20000|noun',
      title: 'Wort 20000',
    })
  }, 30_000) // 20,001 stored words: seconds under a parallel run, not a speed check
})

describe('load: a large list of warnings', () => {
  test('a run with 20,000+ warnings is recorded with every warning', async () => {
    const fake = createFakePayload()
    const warnings = Array.from({ length: 20_001 }, (_, index) => ({
      document: { relationTo: 'scenarios' as const, value: index + 1 },
      kind: 'scenario-link' as const,
      message: `Link ${index} found no match`,
      title: `Scenario ${index}`,
    }))

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), {
      afterLoad: async () => warnings,
      now: steppingClock(),
    })

    expect(importRun.warnings).toHaveLength(20_001)
    expect(fake.docs('import-runs')[0].warnings).toEqual(warnings)
  })
})

describe('load: a load that fails part-way', () => {
  test('records a failed import run with the error, then fails', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })
    const create = fake.spies.create.getMockImplementation()!
    fake.spies.create.mockImplementation(async (args) => {
      if (args.collection === 'words' && args.data.importKey === 'euch|pronoun') {
        throw new Error('connection terminated unexpectedly')
      }
      return create(args)
    })

    await expect(
      loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() }),
    ).rejects.toThrow('connection terminated unexpectedly')

    // der Mann was written before the error: the run says so.
    expect(storedWord(fake, 'Mann|noun')).toBeDefined()
    const runs = fake.docs('import-runs')
    expect(runs).toHaveLength(2)
    expect(runs[1]).toMatchObject({
      error: expect.stringContaining('connection terminated unexpectedly'),
      finishedAt: '2026-11-28T10:00:00.250Z',
      startedAt: '2026-11-28T10:00:00.000Z',
      status: 'failed',
      worterVersion: 'db-test',
    })
  })
})

describe('load: archived words that come back', () => {
  async function importedThenArchived() {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })
    return { fake, id: storedWord(fake, 'Mann|noun').id }
  }

  test('an archived word that comes back unchanged is restored to active', async () => {
    const { fake, id } = await importedThenArchived()
    const versionsBefore = fake.versions('words').length

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      archivedByImport: false,
      id,
      lifecycleStatus: 'active',
    })
    expect(fake.versions('words')).toHaveLength(versionsBefore + 1)
    expect(wordCounts(importRun.counts)).toEqual([
      expect.objectContaining({ created: 0, untouched: 1, updated: 1 }),
    ])
  })

  test('an archived word that comes back changed is restored and updated', async () => {
    const { fake } = await importedThenArchived()

    await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ lifecycleStatus: 'active', rank: 82 })
  })

  test('an edited archived word that comes back changed is restored and reported as a conflict', async () => {
    const { fake, id } = await importedThenArchived()
    await fake.payload.update({ collection: 'words', data: { headword: 'der Mann!' }, id })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      headword: 'der Mann!',
      lifecycleStatus: 'active',
      openImportConflict: true,
      rank: 81,
    })
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1, updated: 0 })])
  })

  test('a word an admin archived stays archived when Wörter still has it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({ collection: 'words', data: { lifecycleStatus: 'archived' }, id })
    fake.spies.update.mockClear()

    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ lifecycleStatus: 'archived' })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })
})

describe('load: open conflicts a later import closes', () => {
  async function withOpenConflict() {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({ collection: 'words', data: { headword: 'der Mann!' }, id })
    await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), { now: steppingClock() })
    return { fake, id }
  }

  test('an editor undid the edit: the word is updated and the conflict withdrawn', async () => {
    const { fake, id } = await withOpenConflict()
    await fake.payload.update({ collection: 'words', data: { headword: 'der Mann' }, id })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ openImportConflict: false, rank: 82 })
    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ status: 'withdrawn' })])
    expect(importRun.conflicts).toEqual([])
  })

  test('Wörter went back to the values last imported: untouched, and the conflict withdrawn', async () => {
    const { fake } = await withOpenConflict()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      headword: 'der Mann!',
      openImportConflict: false,
    })
    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ status: 'withdrawn' })])
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 0, untouched: 2 })])
  })

  test('Wörter dropped the word: it is archived and the conflict withdrawn', async () => {
    const { fake } = await withOpenConflict()

    await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      lifecycleStatus: 'archived',
      openImportConflict: false,
    })
    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ status: 'withdrawn' })])
  })
})

describe('load: the import never publishes an editor draft', () => {
  test('a dropped word with an unpublished draft is archived on the draft and listed as edited', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({
      collection: 'words',
      data: { headword: 'der Mann (draft)' },
      draft: true,
      id,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ _status: 'published', headword: 'der Mann' })
    const latest = fake.versions('words').filter((v) => v.parent === id).at(-1)?.version
    expect(latest).toMatchObject({
      _status: 'draft',
      archivedByImport: true,
      headword: 'der Mann (draft)',
      lifecycleStatus: 'archived',
    })
    expect(importRun.archived).toEqual([expect.objectContaining({ edited: true, importKey: 'Mann|noun' })])
  })
})

describe('load: words imported before fingerprints', () => {
  /** A word as #17's import stored it: import key, no fingerprint. */
  async function legacyWords() {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const legacy = fake.docs('words').map((doc) => {
      const copy: Record<string, unknown> = { ...doc }
      delete copy.importFingerprint
      delete copy.edited
      delete copy.openImportConflict
      delete copy.archivedByImport
      return copy as typeof doc
    })
    return versionedFake({ words: legacy })
  }

  test('a word that still matches Wörter gets its fingerprint and counts untouched', async () => {
    const fake = await legacyWords()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, mann]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun').importFingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ untouched: 2, updated: 0 })])
    fake.spies.update.mockClear()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('a word that differs from Wörter may have been edited: left as it is, reported as a conflict', async () => {
    const fake = await legacyWords()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ openImportConflict: true, rank: 81 })
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1, updated: 0 })])
  })
})

describe('load: review round 1', () => {
  /**
   * Lets an editor write between the import's read of the words and its
   * writes: the first `find` on words returns its snapshot, then `edit` runs.
   */
  function editDuringRun(
    fake: ReturnType<typeof versionedFake>,
    edit: () => Promise<unknown>,
  ) {
    const find = fake.spies.find.getMockImplementation()
    if (!find) throw new Error('The fake find has no implementation')
    fake.spies.find.mockImplementationOnce(async (args) => {
      const snapshot = await find(args)
      await edit()
      return snapshot
    })
  }

  test('an edit published while the import runs is not overwritten: it becomes a conflict', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    editDuringRun(fake, () =>
      fake.payload.update({ collection: 'words', data: { headword: 'der Mann!' }, id }),
    )

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      headword: 'der Mann!',
      openImportConflict: true,
      rank: 81,
    })
    expect(wordCounts(importRun.counts)).toEqual([expect.objectContaining({ conflicts: 1, updated: 0 })])
  })

  test('a draft saved while the import runs is not published', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    editDuringRun(fake, () =>
      fake.payload.update({ collection: 'words', data: { headword: 'der Mann (draft)' }, draft: true, id }),
    )

    await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ _status: 'published', headword: 'der Mann', rank: 81 })
    const latest = fake.versions('words').filter((v) => v.parent === id).at(-1)?.version
    expect(latest).toMatchObject({ _status: 'draft', headword: 'der Mann (draft)', openImportConflict: true })
  })

  test('a draft saved while the import archives the word is archived on the draft, not published', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    editDuringRun(fake, () =>
      fake.payload.update({ collection: 'words', data: { headword: 'der Mann (draft)' }, draft: true, id }),
    )

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(storedWord(fake, 'Mann|noun')).toMatchObject({ headword: 'der Mann', lifecycleStatus: 'active' })
    expect(importRun.archived).toEqual([expect.objectContaining({ edited: true, importKey: 'Mann|noun' })])
  })

  test('a draft with an empty headword still gets a titled conflict and archive entry', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann, euch]), { now: steppingClock() })
    for (const importKey of ['Mann|noun', 'euch|pronoun']) {
      await fake.payload.update({
        collection: 'words',
        data: { headword: '' },
        draft: true,
        id: storedWord(fake, importKey).id,
      })
    }

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), {
      now: steppingClock(),
    })

    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ title: 'Mann|noun' })])
    expect(importRun.conflicts).toEqual([expect.objectContaining({ title: 'Mann|noun' })])
    expect(importRun.archived).toEqual([expect.objectContaining({ title: 'euch|pronoun' })])
  })

  test('a word from before fingerprints that Wörter dropped is listed as edited: nobody can tell', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const legacy = fake.docs('words').map((doc) => {
      const copy: Record<string, unknown> = { ...doc }
      delete copy.importFingerprint
      return copy as typeof doc
    })
    const legacyFake = versionedFake({ words: legacy })

    const { importRun } = await loadBundle(legacyFake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(importRun.archived).toEqual([expect.objectContaining({ edited: true, importKey: 'Mann|noun' })])
  })

  test('an open conflict on a word an admin archived is withdrawn when Wörter drops the word', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein, mann]), { now: steppingClock() })
    const id = storedWord(fake, 'Mann|noun').id
    await fake.payload.update({ collection: 'words', data: { headword: 'der Mann!' }, id })
    await loadBundle(fake.payload, bundleOf([sein, { ...mann, rank: 82 }]), { now: steppingClock() })
    await fake.payload.update({ collection: 'words', data: { lifecycleStatus: 'archived' }, id })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]), { now: steppingClock() })

    expect(fake.docs('import-conflicts')).toEqual([expect.objectContaining({ status: 'withdrawn' })])
    expect(storedWord(fake, 'Mann|noun')).toMatchObject({
      archivedByImport: false,
      lifecycleStatus: 'archived',
      openImportConflict: false,
    })
    expect(importRun.archived).toEqual([])
  })
})
