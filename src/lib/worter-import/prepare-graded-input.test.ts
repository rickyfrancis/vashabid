// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertReadingRows, type WorterInputLinkRow } from './test-support/worter-reading'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

/** Graded-input links as Wörter stores them (from the snapshot), out of order. */
const inputLinks: WorterInputLinkRow[] = [
  {
    account: 'none',
    cefr_max: 'C2',
    cefr_min: 'C1',
    checked: '2026-11-24',
    description: 'Easy German’s C1 playlist.',
    free: 1,
    from_batch: 30,
    id: 'easy-german-c1',
    kind: 'video',
    level_by: 'publisher',
    license_note: '© Easy German, on YouTube.',
    maintained: 'active',
    name: 'Easy German: C1',
    publisher: 'Easy German',
    sort: 22,
    terms_url: 'https://www.youtube.com/t/terms',
    transcript: 'subtitles',
    until_batch: null,
    url: 'https://www.youtube.com/playlist?list=c1',
  },
  {
    account: 'optional',
    cefr_max: 'A1',
    cefr_min: 'A1',
    checked: '2026-11-24',
    description: 'Video course for beginners: Nico, a young Spaniard, arrives in Germany.',
    free: 1,
    from_batch: 1,
    id: 'dw-nicos-weg-a1',
    kind: 'video, text',
    level_by: 'estimate',
    license_note: '© Deutsche Welle. Free; an account only saves progress.',
    maintained: 'complete',
    name: 'Nicos Weg A1',
    publisher: 'Deutsche Welle',
    sort: 0,
    terms_url: null,
    transcript: 'full',
    until_batch: 15,
    url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
  },
]

function prepare(rows: readonly WorterInputLinkRow[] = inputLinks, options: Partial<PrepareOptions> = {}) {
  const databasePath = createWorterDatabase([])
  insertReadingRows(databasePath, { inputLinks: rows })
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: graded-input links', () => {
  test("every link in Wörter's order, with every field the import keeps", () => {
    const bundle = prepare()
    const links = bundle.collections['graded-input-links']

    expect(links.map((link) => link.importKey)).toEqual(['dw-nicos-weg-a1', 'easy-german-c1'])
    expect(links[0]).toEqual({
      account: 'optional',
      cefrMax: 'A1',
      cefrMin: 'A1',
      checkedDate: '2026-11-24',
      description: 'Video course for beginners: Nico, a young Spaniard, arrives in Germany.',
      free: true,
      fromBatch: 1,
      importKey: 'dw-nicos-weg-a1',
      kinds: ['video', 'text'],
      levelBy: 'estimate',
      licenseNote: '© Deutsche Welle. Free; an account only saves progress.',
      maintained: 'complete',
      name: 'Nicos Weg A1',
      order: 0,
      publisher: 'Deutsche Welle',
      termsUrl: null,
      transcript: 'full',
      untilBatch: 15,
      url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
    })
    expect(links[1]).toMatchObject({ kinds: ['video'], untilBatch: null })
    expect(bundle.manifest.counts['graded-input-links']).toBe(2)
  })

  test('a subset (the seed fixture) keeps every link', () => {
    expect(prepare(inputLinks, { batches: [1] }).collections['graded-input-links']).toHaveLength(2)
  })

  test.each([
    ['kind', { kind: 'video, game' }, /Unknown Wörter graded-input kind "game" for dw-nicos-weg-a1/],
    ['transcript', { transcript: 'partial' }, /Unknown Wörter graded-input transcript "partial" for dw-nicos-weg-a1/],
    ['level by', { level_by: 'guess' }, /Unknown Wörter graded-input level by "guess" for dw-nicos-weg-a1/],
    ['account', { account: 'paid' }, /Unknown Wörter graded-input account "paid" for dw-nicos-weg-a1/],
    ['maintained', { maintained: 'dead' }, /Unknown Wörter graded-input maintained "dead" for dw-nicos-weg-a1/],
    ['CEFR level', { cefr_min: 'A0' }, /Unknown Wörter graded-input CEFR level "A0" for dw-nicos-weg-a1/],
  ])('an unknown %s stops prepare', (_what, change, message) => {
    expect(() => prepare([{ ...inputLinks[1], ...change }])).toThrow(message)
  })
})
