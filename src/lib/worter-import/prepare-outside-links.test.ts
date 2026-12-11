// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'
import { insertLinkTemplates, type WorterLinkTemplateRow } from './test-support/worter-outside-links'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const sein: WorterWordRow = { batch: 1, cefr: 'A1', display: 'sein', lemma: 'sein', pos: 'verb', rank: 2 }

/** As Wörter stores them, in Wörter's order. */
const templates: WorterLinkTemplateRow[] = [
  {
    kind: 'dictionary',
    license: 'Not open (free to view)',
    name: 'DWDS',
    note: 'Definitions, collocations, corpus examples, frequency curve. Homographs: use words.dwds_url instead',
    url_pattern: 'https://www.dwds.de/wb/{w}',
  },
  {
    kind: 'video',
    license: 'Not open (free to use)',
    name: 'YouGlish',
    note: 'YouTube clips where people say the word',
    url_pattern: 'https://youglish.com/pronounce/{w}/german',
  },
  {
    kind: 'corpus',
    license: null,
    name: ' Wikipedia ',
    note: null,
    url_pattern: 'https://de.wikipedia.org/w/index.php?search=%22{w}%22&fulltext=1&ns0=1',
  },
]

function prepared(rows: readonly WorterLinkTemplateRow[]) {
  const databasePath = createWorterDatabase([sein])
  insertLinkTemplates(databasePath, rows)
  return prepareBundle({ databasePath, source })
}

describe('prepare: the outside link templates', () => {
  test("are one global document: Wörter's templates in Wörter's order, each shown", () => {
    const bundle = prepared(templates)

    expect(bundle.globals['outside-links']).toEqual({
      importKey: 'outside-links',
      templates: [
        {
          kind: 'dictionary',
          licenseNote: 'Not open (free to view)',
          name: 'DWDS',
          note: 'Definitions, collocations, corpus examples, frequency curve. Homographs: use words.dwds_url instead',
          shown: true,
          urlPattern: 'https://www.dwds.de/wb/{w}',
        },
        {
          kind: 'video',
          licenseNote: 'Not open (free to use)',
          name: 'YouGlish',
          note: 'YouTube clips where people say the word',
          shown: true,
          urlPattern: 'https://youglish.com/pronounce/{w}/german',
        },
        {
          kind: 'corpus',
          licenseNote: null,
          name: 'Wikipedia',
          note: null,
          shown: true,
          urlPattern: 'https://de.wikipedia.org/w/index.php?search=%22{w}%22&fulltext=1&ns0=1',
        },
      ],
    })
    expect(bundle.manifest.counts['outside-links']).toBe(1)
  })

  test('a subset (the seed fixture) carries every template too', () => {
    const databasePath = createWorterDatabase([sein])
    insertLinkTemplates(databasePath, templates)

    const bundle = prepareBundle({ batches: [1], databasePath, source })

    expect(bundle.globals['outside-links'].templates).toHaveLength(3)
  })

  test('refuses an unknown kind or a pattern that is not https with exactly one {w}', () => {
    expect(() => prepared([{ ...templates[0], kind: 'podcast' }])).toThrow(/kind "podcast"/)
    expect(() => prepared([{ ...templates[0], url_pattern: 'http://www.dwds.de/wb/{w}' }])).toThrow(/DWDS/)
    expect(() => prepared([{ ...templates[0], url_pattern: 'https://www.dwds.de/wb/' }])).toThrow(/DWDS/)
    expect(() => prepared([{ ...templates[0], url_pattern: 'https://www.dwds.de/{w}/{w}' }])).toThrow(/DWDS/)
  }, 30_000) // Four prepares: seconds under a parallel run on a shared machine, not a speed check
})
