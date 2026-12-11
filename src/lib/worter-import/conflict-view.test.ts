// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { PreparedCefrMilestones } from './cefr-milestones'
import { resolveImportConflict } from './conflict-actions'
import { conflictView, openConflictOfDocument, openConflictOfGlobal } from './conflict-view'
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

async function conflictedMann() {
  const fake = createFakePayload({}, { versioned: ['words'] })
  await loadBundle(fake.payload, preparedBundle({ words: [mann] }))
  const id = fake.docs('words')[0].id
  await fake.payload.update({
    collection: 'words',
    data: { english: { meanings: [{ meaning: 'man (adult male)' }] } },
    id,
  })
  await loadBundle(fake.payload, preparedBundle({ words: [changedMann] }))
  return { conflict: fake.docs('import-conflicts')[0], fake, id }
}

describe('conflict view: what the admin shows of an open import conflict', () => {
  test("a conflicted word's form shows the conflict and the fields Wörter would change", async () => {
    const { conflict, fake, id } = await conflictedMann()

    const view = await openConflictOfDocument(fake.payload, 'words', id)

    expect(view).toMatchObject({
      conflictID: conflict.id,
      incomingFingerprint: conflict.incomingFingerprint,
      status: 'open',
      title: 'der Mann',
      worterVersion: 'db-test',
    })
    expect(view?.changes).toEqual([
      { current: 'man (adult male)', incoming: 'man, husband, guy', path: 'English terms' },
      { current: '81', incoming: '82', path: 'Rank' },
    ])
  })

  test('a document without an open conflict shows nothing, also once the conflict is resolved', async () => {
    const { conflict, fake, id } = await conflictedMann()
    const frauRow = { ...mann, headword: 'die Frau', importKey: 'Frau|noun', lemma: 'Frau', slug: 'die-frau' }
    await loadBundle(fake.payload, preparedBundle({ words: [changedMann, frauRow] }))
    const frau = fake.docs('words').find((word) => word.importKey === 'Frau|noun')

    expect(await openConflictOfDocument(fake.payload, 'words', frau!.id)).toBeNull()
    await resolveImportConflict(fake.payload, { action: 'keep', conflict: conflict.id,
      incomingFingerprint: conflict.incomingFingerprint as string, user: editor })
    expect(await openConflictOfDocument(fake.payload, 'words', id)).toBeNull()
  })

  test("the conflict's own page links its document, and shows who resolved it once closed", async () => {
    const { conflict, fake, id } = await conflictedMann()

    expect(await conflictView(fake.payload, conflict.id)).toMatchObject({
      changes: expect.arrayContaining([expect.objectContaining({ path: 'Rank' })]),
      document: { adminURL: `/admin/collections/words/${id}`, label: 'Words' },
      status: 'open',
    })

    await resolveImportConflict(fake.payload, {
      action: 'take',
      conflict: conflict.id,
      incomingFingerprint: conflict.incomingFingerprint as string,
      now: () => new Date('2026-12-11T09:00:00.000Z'),
      user: editor,
    })

    expect(await conflictView(fake.payload, conflict.id)).toMatchObject({
      changes: [],
      resolvedAt: '2026-12-11T09:00:00.000Z',
      resolvedBy: editor.id,
      status: 'taken',
    })
  })

  test("a conflicted global's page shows its conflict and links to the global", async () => {
    const milestones: PreparedCefrMilestones = {
      importKey: 'cefr-milestones',
      milestones: [{ batch: 15, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 }],
    }
    const fake = createFakePayload()
    await loadBundle(fake.payload, preparedBundle({}, { 'cefr-milestones': milestones }))
    const stored = fake.global('cefr-milestones') as { milestones: object[] }
    fake.setGlobal('cefr-milestones', { ...stored, milestones: [{ ...stored.milestones[0], batch: 14 }] })
    await loadBundle(
      fake.payload,
      preparedBundle({}, { 'cefr-milestones': { ...milestones, milestones: [{ ...milestones.milestones[0], batch: 16 }] } }),
    )

    const view = await openConflictOfGlobal(fake.payload, 'cefr-milestones')

    expect(view?.changes).toEqual([{ current: '14', incoming: '16', path: 'Milestones 1 › Batch' }])
    expect(await conflictView(fake.payload, view!.conflictID)).toMatchObject({
      document: { adminURL: '/admin/globals/cefr-milestones', label: 'CEFR milestones' },
    })
  })
})
