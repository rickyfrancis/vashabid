// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertSources, type WorterSourceRow } from './test-support/worter-sources'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

/** Rows as Wörter stores them (from the snapshot). */
const tatoeba: WorterSourceRow = {
  attribution: 'Tatoeba contributors (sentence IDs in examples.source_id; https://tatoeba.org/sentences/show/{id})',
  license: 'CC BY 2.0 FR',
  name: 'Tatoeba',
  url: 'https://tatoeba.org/',
  used_for: 'example sentences with English translations; reading pool (reading_pool)',
}
const grimm: WorterSourceRow = {
  attribution: 'Grimm Grammar, Center for Open Educational Resources and Language Learning (COERLL), UT Austin',
  license: 'CC BY 4.0',
  name: 'Grimm Grammar (COERLL, University of Texas at Austin)',
  url: 'https://coerll.utexas.edu/gg/',
  used_for: "grammar_explanations (source = 'grimm'), grammar_exercises (source = 'grimm')",
}
const ownExplanations: WorterSourceRow = {
  attribution: 'Wörter project (own text)',
  license: 'Own text, written for this database',
  name: 'Wörter: own grammar explanations',
  used_for: "grammar_explanations (source = 'worter'): build/data/explanations_own.json",
}
const ownPrepositions: WorterSourceRow = {
  attribution: 'Wörter project (own list)',
  license: 'Own list, written for this database',
  name: 'Wörter: own list of fixed prepositions',
}

function prepare(rows: readonly WorterSourceRow[], options: Partial<PrepareOptions> = {}) {
  const databasePath = createWorterDatabase([])
  insertSources(databasePath, rows)
  return prepareBundle({ databasePath, source, ...options })
}

const sourcesOf = (...rows: WorterSourceRow[]) => prepare(rows).collections.sources
const keyOf = (name: string) => sourcesOf({ ...grimm, name })[0].importKey

describe('prepare: sources', () => {
  test("every outside source in Wörter's order, with its name, link, license and attribution, and never what Wörter used it for", () => {
    const bundle = prepare([tatoeba, grimm])

    expect(bundle.collections.sources).toEqual([
      {
        attribution: 'Tatoeba contributors',
        importKey: 'tatoeba',
        license: 'CC BY 2.0 FR',
        name: 'Tatoeba',
        order: 1,
        url: 'https://tatoeba.org/',
      },
      {
        attribution: 'Grimm Grammar, Center for Open Educational Resources and Language Learning (COERLL), UT Austin',
        importKey: 'grimm-grammar-coerll-university-of-texas-at-austin',
        license: 'CC BY 4.0',
        name: 'Grimm Grammar (COERLL, University of Texas at Austin)',
        order: 2,
        url: 'https://coerll.utexas.edu/gg/',
      },
    ])
    expect(bundle.manifest.counts.sources).toBe(2)
  })

  test("Wörter's own texts are left out, whatever they are called", () => {
    const renamed = { ...ownExplanations, name: 'Explanations of 2027' }

    expect(sourcesOf(ownExplanations, tatoeba, ownPrepositions, renamed).map((entry) => entry.name)).toEqual(['Tatoeba'])
  })

  test('a source without a link, or with an own license but a link, is an outside source', () => {
    const book = { attribution: 'A. Author', license: '© A. Author', name: 'A printed grammar' }
    const ownLicense = { ...grimm, license: 'Own license of the project' }

    expect(sourcesOf(book, ownLicense)).toMatchObject([{ name: 'A printed grammar', url: null }, { name: grimm.name }])
  })

  test('a link that is not https is left out, the source kept', () => {
    expect(sourcesOf({ ...grimm, url: 'javascript:alert(1)' })).toMatchObject([{ name: grimm.name, url: null }])
  })

  test("a page that has moved since Wörter noted it is linked where it is now, and only that one", () => {
    const opus = { ...grimm, url: 'https://opus.nlpl.eu/OpenSubtitles/de&en/v2024/OpenSubtitles' }
    expect(sourcesOf(opus)[0].url).toBe('https://opus.nlpl.eu/datasets/OpenSubtitles?pair=de&en')
    expect(sourcesOf({ ...opus, url: 'https://opus.nlpl.eu/other' })[0].url).toBe('https://opus.nlpl.eu/other')
  })

  test('a subset (the seed fixture) keeps every source', () => {
    expect(prepare([tatoeba, grimm], { batches: [1] }).collections.sources).toHaveLength(2)
  })
})

describe("prepare: a source's key", () => {
  test.each([
    ['a download date', 'Ding de-en dictionary (devel 2026-11-10)', 'Ding de-en dictionary (devel 2027-02-01)'],
    ['a version', 'DErivBase v2.0 and v1.4.1 (IMS Stuttgart)', 'DErivBase v2.1 and v1.4.1 (IMS Stuttgart)'],
    ['a year', 'Leipzig Corpora Collection: deu_news_2024_1M', 'Leipzig Corpora Collection: deu_news_2025_1M'],
  ])('stays the same when Wörter refreshes the source: %s', (_what, before, after) => {
    expect(keyOf(after)).toBe(keyOf(before))
  })

  test('is readable, and another name is another key', () => {
    expect(keyOf('Ding de-en dictionary (devel 2026-11-10)')).toBe('ding-de-en-dictionary-devel')
    expect(keyOf('Österreichisches Wörterbuch')).toBe('oesterreichisches-woerterbuch')
    expect(keyOf('FrequencyWords')).not.toBe(keyOf('Frequency lists'))
  })

  test('two sources that differ only in a date or version each have their own; none is lost', () => {
    const years = ['News 2024', 'News 2025', 'News 2025'].map((name) => ({ ...grimm, name }))

    expect(sourcesOf(...years).map((entry) => entry.importKey)).toEqual(['news', 'news-2025', 'news-2025-2'])
  })

  test('a name with nothing left but a date or no Latin letters still has one', () => {
    expect(keyOf('2024')).toBe('2024')
    expect(keyOf('বাংলা অভিধান')).toBe('source')
  })

  test('a source without a name stops prepare', () => {
    expect(() => sourcesOf({ ...grimm, name: ' ' })).toThrow(/A Wörter source has no name/)
  })
})

describe("prepare: Wörter's database names never reach a reader", () => {
  const texts = (row: Partial<WorterSourceRow>) => {
    const [{ attribution, license }] = sourcesOf({ ...grimm, ...row })
    return { attribution, license }
  }

  test('the rows that name them today have texts written by hand', () => {
    expect(
      texts({
        attribution: 'Speaker in examples.audio_by, attribution link in examples.audio_attribution_url',
        license:
          'Per recording (examples.audio_license): CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
      }),
    ).toEqual({
      attribution: 'The speaker named next to each recording',
      license: 'Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
    })
    expect(
      texts({
        attribution: 'ZUM.de, authors in grammar_exercises.author',
        license: 'Per exercise (grammar_exercises.license); only open licenses kept',
      }),
    ).toEqual({
      attribution: 'ZUM.de and the authors named under each exercise',
      license: 'Per exercise, named under each; only open licenses kept',
    })
    expect(
      texts({ license: 'GPL-3.0-or-later (the program); the IPA is its output, stored in build/data/ipa_espeak.json' })
        .license,
    ).toBe('GPL-3.0-or-later (the program); the IPA is its output')
  })

  test('in a text nobody has rewritten yet, a bracket that names one is cut; a text that still names one is left out', () => {
    expect(
      texts({ attribution: 'New project contributors (IDs in examples.source_id)', license: 'CC BY 4.0 (see examples)' }),
    ).toEqual({ attribution: 'New project contributors', license: 'CC BY 4.0 (see examples)' })
    expect(
      texts({ attribution: 'See grammar_exercises', license: 'As stored in build/data/new.json' }),
    ).toEqual({ attribution: null, license: null })
  })

  test('names that only look like one stay: file names, web addresses, other projects', () => {
    const attribution =
      'LanguageTool contributors (grammar.xml, false-friends.xml); Netzverb (www.verbformen.de), German_PNV_Krenn'

    expect(texts({ attribution }).attribution).toBe(attribution)
  })
})
