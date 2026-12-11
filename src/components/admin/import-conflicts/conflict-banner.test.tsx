// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '@/lib/payload/seed/test-support/fake-payload'
import type { PreparedWord } from '@/lib/worter-import/bundle'
import { loadBundle } from '@/lib/worter-import/load'
import { preparedBundle } from '@/lib/worter-import/test-support/prepared-bundle'
import { noWordMeasures } from '@/lib/worter-import/word-measures'
import { ImportConflictBanner } from './conflict-banner'
import { ImportConflictPage } from './conflict-page'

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
const editor = { accountStatus: 'active', collection: 'users', id: 7, role: 'editor' }

async function conflictedMann() {
  const fake = createFakePayload({}, { versioned: ['words'] })
  await loadBundle(fake.payload, preparedBundle({ words: [mann] }))
  const id = fake.docs('words')[0].id
  await fake.payload.update({ collection: 'words', data: { english: { meanings: [{ meaning: 'male' }] } }, id })
  await loadBundle(fake.payload, preparedBundle({ words: [{ ...mann, rank: 82 }] }))
  return { conflict: fake.docs('import-conflicts')[0], fake, id }
}

describe('the import conflict banner above a document’s fields', () => {
  test('a conflicted word shows its conflict and the incoming values', async () => {
    const { fake, id } = await conflictedMann()

    render(await ImportConflictBanner({ collectionSlug: 'words', id, payload: fake.payload, user: editor }))

    expect(screen.getByRole('region', { name: 'Import conflict' })).toBeVisible()
    expect(screen.getByRole('row', { name: 'Rank 81 82' })).toBeVisible()
    expect(screen.getByRole('button', { name: "Take Wörter's version" })).toBeVisible()
  })

  test('nothing for a new document, a document without a conflict, or someone who may not act', async () => {
    const { fake, id } = await conflictedMann()

    expect(await ImportConflictBanner({ collectionSlug: 'words', payload: fake.payload, user: editor })).toBeNull()
    expect(
      await ImportConflictBanner({ collectionSlug: 'scenarios', id: 1, payload: fake.payload, user: editor }),
    ).toBeNull()
    expect(
      await ImportConflictBanner({ collectionSlug: 'words', id, payload: fake.payload, user: { ...editor, role: 'learner' } }),
    ).toBeNull()
  })
})

describe('the import conflict’s own page', () => {
  test('shows the changes, links the document and offers the actions', async () => {
    const { conflict, fake, id } = await conflictedMann()

    render(await ImportConflictPage({ id: conflict.id, payload: fake.payload, user: editor }))

    expect(screen.getByRole('link', { name: 'Open the document (Words)' })).toHaveAttribute(
      'href',
      `/admin/collections/words/${id}`,
    )
    expect(screen.getByRole('row', { name: 'Rank 81 82' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeVisible()
  })
})
