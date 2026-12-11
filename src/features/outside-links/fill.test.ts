import { describe, expect, test } from 'vitest'

import { fillOutsideLinks } from './fill'
import type { OutsideLinkTemplate } from './templates'

const template = (
  name: string,
  kind: OutsideLinkTemplate['kind'],
  urlPattern: string,
  extra: Partial<OutsideLinkTemplate> = {},
): OutsideLinkTemplate => ({ kind, licenseNote: null, name, note: null, shown: true, urlPattern, ...extra })

const dwds = template('DWDS', 'dictionary', 'https://www.dwds.de/wb/{w}', {
  licenseNote: 'Not open (free to view)',
  note: 'Definitions, collocations, corpus examples.',
})
const dwdsCorpus = template('DWDS corpus', 'corpus', 'https://www.dwds.de/r/?q={w}&corpus=kern')
const wikipedia = template('Wikipedia', 'corpus', 'https://de.wikipedia.org/w/index.php?search=%22{w}%22&fulltext=1&ns0=1', {
  licenseNote: 'CC BY-SA',
})
const youglish = template('YouGlish', 'video', 'https://youglish.com/pronounce/{w}/german')
const wiktionary = template('Wiktionary (German)', 'dictionary', 'https://de.wiktionary.org/wiki/{w}')

const urls = (groups: ReturnType<typeof fillOutsideLinks>) =>
  groups.flatMap((group) => group.links.map((link) => link.url))

describe('filling the outside link templates for a word', () => {
  test("replaces {w} with the word's lemma, URL-encoded: umlauts, ß, spaces", () => {
    expect(urls(fillOutsideLinks([youglish], { dwdsUrl: null, lemma: 'schön' }))).toEqual([
      'https://youglish.com/pronounce/sch%C3%B6n/german',
    ])
    expect(urls(fillOutsideLinks([youglish], { dwdsUrl: null, lemma: 'Straße' }))).toEqual([
      'https://youglish.com/pronounce/Stra%C3%9Fe/german',
    ])
    expect(urls(fillOutsideLinks([wikipedia], { dwdsUrl: null, lemma: ' zum Beispiel ' }))).toEqual([
      'https://de.wikipedia.org/w/index.php?search=%22zum%20Beispiel%22&fulltext=1&ns0=1',
    ])
    expect(urls(fillOutsideLinks([dwdsCorpus], { dwdsUrl: null, lemma: 'Rock & Roll/Pop' }))).toEqual([
      'https://www.dwds.de/r/?q=Rock%20%26%20Roll%2FPop&corpus=kern',
    ])
  })

  test("the DWDS dictionary link is the word's own DWDS link where it has one (homographs), else the filled template", () => {
    expect(
      urls(fillOutsideLinks([dwds, dwdsCorpus], { dwdsUrl: 'https://www.dwds.de/wb/sein#3', lemma: 'sein' })),
    ).toEqual(['https://www.dwds.de/wb/sein#3', 'https://www.dwds.de/r/?q=sein&corpus=kern'])
    expect(urls(fillOutsideLinks([dwds], { dwdsUrl: null, lemma: 'schön' }))).toEqual([
      'https://www.dwds.de/wb/sch%C3%B6n',
    ])
    // Only an https link replaces it.
    expect(urls(fillOutsideLinks([dwds], { dwdsUrl: 'javascript:alert(1)', lemma: 'schön' }))).toEqual([
      'https://www.dwds.de/wb/sch%C3%B6n',
    ])
  })

  test('groups the shown links by kind, in the order the templates are listed, with name, license note and note', () => {
    const groups = fillOutsideLinks(
      [dwds, wikipedia, youglish, { ...wiktionary, shown: false }, dwdsCorpus],
      { dwdsUrl: null, lemma: 'Haus' },
    )

    expect(groups).toEqual([
      {
        kind: 'dictionary',
        links: [
          {
            licenseNote: 'Not open (free to view)',
            name: 'DWDS',
            note: 'Definitions, collocations, corpus examples.',
            url: 'https://www.dwds.de/wb/Haus',
          },
        ],
      },
      {
        kind: 'corpus',
        links: [
          {
            licenseNote: 'CC BY-SA',
            name: 'Wikipedia',
            note: null,
            url: 'https://de.wikipedia.org/w/index.php?search=%22Haus%22&fulltext=1&ns0=1',
          },
          { licenseNote: null, name: 'DWDS corpus', note: null, url: 'https://www.dwds.de/r/?q=Haus&corpus=kern' },
        ],
      },
      {
        kind: 'video',
        links: [{ licenseNote: null, name: 'YouGlish', note: null, url: 'https://youglish.com/pronounce/Haus/german' }],
      },
    ])
  })

  test('leaves out a template whose pattern is unusable, and lists nothing for a word without a lemma', () => {
    expect(
      fillOutsideLinks(
        [template('Broken', 'corpus', 'http://example.org/{w}'), template('No word', 'corpus', 'https://example.org/')],
        { dwdsUrl: null, lemma: 'Haus' },
      ),
    ).toEqual([])
    expect(fillOutsideLinks([youglish], { dwdsUrl: null, lemma: '  ' })).toEqual([])
  })
})
