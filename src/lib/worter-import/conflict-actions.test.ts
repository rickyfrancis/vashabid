// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { resolveImportConflict } from './conflict-actions'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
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
