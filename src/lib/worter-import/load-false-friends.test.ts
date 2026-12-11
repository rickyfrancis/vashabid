// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { PreparedFalseFriend } from './false-friends'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const also: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['so'],
  gender: null,
  headword: 'also',
  importKey: 'also|adverb',
  lemma: 'also',
  measures: noWordMeasures,
  rank: 31,
  slug: 'also',
  usageLabels: [],
  wordType: 'adverb',
}

const alsoFriend: PreparedFalseFriend = {
  englishWordGerman: 'auch',
  example: 'Also haben wir uns für die Alternative entschieden.',
  german: 'also',
  importKey: 'also',
  means: 'thus; therefore; so',
  notMeans: 'also',
  word: 'also|adverb',
}
const advokat: PreparedFalseFriend = {
  englishWordGerman: 'Befürworter',
  example: null,
  german: 'Advokat',
  importKey: 'Advokat',
  means: 'attorney; lawyer',
  notMeans: 'advocate',
  word: null,
}

function bundleOf(friends: PreparedFalseFriend[], words: PreparedWord[] = [also]) {
  return preparedBundle({ 'false-friends': friends, words })
}

const now = () => new Date('2026-12-11T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'false-friends'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, collection: string, importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function friendCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'false-friends')
}

describe('load: false friends', () => {
  test('the first import creates each false friend published, linked to its word', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([alsoFriend, advokat]), { now })

    expect(stored(fake, 'false-friends', 'also')).toMatchObject({
      _status: 'published',
      edited: false,
      englishWordGerman: 'auch',
      example: 'Also haben wir uns für die Alternative entschieden.',
      german: 'also',
      lifecycleStatus: 'active',
      means: 'thus; therefore; so',
      notMeans: 'also',
      word: stored(fake, 'words', 'also|adverb').id,
    })
    expect(stored(fake, 'false-friends', 'Advokat')).toMatchObject({ example: null, word: null })
    expect(friendCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2 })
  })

  test('a repeat import leaves every false friend untouched', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([alsoFriend, advokat]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([alsoFriend, advokat]), { now })

    expect(friendCounts(importRun)).toMatchObject({ untouched: 2, updated: 0 })
  })

  test('a Wörter change updates an unedited false friend; an edited one becomes an import conflict', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([alsoFriend, advokat]), { now })
    await fake.payload.update({
      collection: 'false-friends',
      data: { means: 'lawyer' },
      id: stored(fake, 'false-friends', 'Advokat').id,
    } as never)

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...alsoFriend, means: 'so; therefore' }, { ...advokat, englishWordGerman: 'Fürsprecher' }]),
      { now },
    )

    expect(friendCounts(importRun)).toMatchObject({ conflicts: 1, updated: 1 })
    expect(stored(fake, 'false-friends', 'also')).toMatchObject({ means: 'so; therefore' })
    expect(stored(fake, 'false-friends', 'Advokat')).toMatchObject({
      englishWordGerman: 'Befürworter',
      means: 'lawyer',
      openImportConflict: true,
    })
  })

  test('a false friend Wörter no longer has is archived', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([alsoFriend, advokat]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([alsoFriend]), { now })

    expect(friendCounts(importRun)).toMatchObject({ archived: 1 })
    expect(stored(fake, 'false-friends', 'Advokat')).toMatchObject({ lifecycleStatus: 'archived' })
  })
})
