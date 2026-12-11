// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const word = (lemma: string, rank: number): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: [],
  gender: null,
  headword: lemma,
  importKey: `${lemma}|adjective`,
  lemma,
  measures: noWordMeasures,
  rank,
  slug: lemma.toLowerCase(),
  usageLabels: [],
  wordType: 'adjective',
})
const schoen: PreparedWord = {
  ...word('schön', 100),
  pronunciation: {
    dwdsUrl: 'https://www.dwds.de/wb/sch%C3%B6n',
    hyphenation: 'schön',
    ipa: '[ʃøːn]',
    recordingUrl: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/63/De-schön.ogg/De-schön.ogg.mp3',
  },
}
const leise: PreparedWord = {
  ...word('leise', 900),
  pronunciation: { dwdsUrl: null, hyphenation: null, ipa: null, recordingUrl: null },
}

const now = () => new Date('2026-12-11T10:00:00.000Z')
const stored = (fake: ReturnType<typeof createFakePayload>, importKey: string) =>
  fake.docs('words').find((doc) => doc.importKey === importKey)
const wordCounts = (importRun: Awaited<ReturnType<typeof loadBundle>>['importRun']) =>
  importRun.counts?.find((counts) => counts.collection === 'words')

describe("load: a word's pronunciation and DWDS link", () => {
  test('are stored on the word, and a repeat import leaves the word untouched', async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    const bundle = preparedBundle({ words: [schoen, leise] })
    await loadBundle(fake.payload, bundle, { now })

    expect(stored(fake, 'schön|adjective')).toMatchObject({
      dwdsUrl: 'https://www.dwds.de/wb/sch%C3%B6n',
      hyphenation: 'schön',
      ipa: '[ʃøːn]',
      recordingUrl: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/63/De-schön.ogg/De-schön.ogg.mp3',
    })
    expect(stored(fake, 'leise|adjective')).toMatchObject({
      dwdsUrl: null,
      hyphenation: null,
      ipa: null,
      recordingUrl: null,
    })

    fake.spies.update.mockClear()
    const { importRun } = await loadBundle(fake.payload, bundle, { now })
    expect(wordCounts(importRun)).toMatchObject({ untouched: 2 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test("a word imported before #28 gets Wörter's pronunciation as an update; one without keeps its fingerprint", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    const before = (prepared: PreparedWord): PreparedWord => {
      const { pronunciation, ...rest } = prepared
      void pronunciation
      return rest
    }
    await loadBundle(fake.payload, preparedBundle({ words: [before(schoen), before(leise)] }), { now })
    const fingerprintOfLeise = stored(fake, 'leise|adjective')?.importFingerprint

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [schoen, leise] }), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, untouched: 1, updated: 1 })
    expect(stored(fake, 'schön|adjective')).toMatchObject({ edited: false, ipa: '[ʃøːn]' })
    expect(stored(fake, 'leise|adjective')?.importFingerprint).toBe(fingerprintOfLeise)
  })

  test("an editor's IPA marks the word edited: Wörter's next change is a conflict", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(fake.payload, preparedBundle({ words: [leise] }), { now })
    await fake.payload.update({
      collection: 'words',
      data: { ipa: '[ˈlaɪ̯zə]' },
      id: stored(fake, 'leise|adjective')?.id,
    } as never)

    const changed: PreparedWord = {
      ...leise,
      pronunciation: { ...leise.pronunciation!, hyphenation: 'lei·se' },
    }
    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [changed] }), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'leise|adjective')).toMatchObject({
      hyphenation: null,
      ipa: '[ˈlaɪ̯zə]',
      openImportConflict: true,
    })
  })
})
