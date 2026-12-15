import { describe, expect, test } from 'vitest'

import { licenseDeed, licenseParts } from './licenses'

const links = (text: string) => licenseParts(text).filter((part) => part.url !== null)

describe("a license's deed", () => {
  test.each([
    ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
    ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
    ['CC BY-NC-SA 3.0', 'https://creativecommons.org/licenses/by-nc-sa/3.0/'],
    ['CC BY 2.0 FR', 'https://creativecommons.org/licenses/by/2.0/fr/'],
    ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
    ['GPL-2.0-or-later', 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html'],
    ['GPL-3.0-or-later', 'https://www.gnu.org/licenses/gpl-3.0.html'],
    ['LGPL 2.1', 'https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html'],
  ])('%s', (name, url) => {
    expect(licenseDeed(name)).toBe(url)
    expect(licenseParts(name)).toEqual([{ text: name, url }])
  })

  test.each(['CC BY', 'CC BY 9.0', 'PD', 'GFDL', 'MIT (model)', '© Goethe-Institut (reference only)', '', null])(
    'none for %s: no version, or no deed of its own',
    (name) => expect(licenseDeed(name)).toBeNull(),
  )
})

describe('a license text with the licenses it names linked', () => {
  test.each([
    'Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
    'CC BY-SA 4.0 (chosen; also offered under LGPL 2.1)',
    'CC BY (downloadable corpora; no version given). Terms: https://wortschatz.uni-leipzig.de/en/usage',
    'Not open (free to view); only page URLs are stored',
  ])('keeps every word: %s', (text) => {
    expect(
      licenseParts(text)
        .map((part) => part.text)
        .join(''),
    ).toBe(text)
  })

  test('links each license named, with the words that belong to its name', () => {
    expect(links('Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked')).toEqual([
      { text: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { text: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
    ])
    expect(links('GPL-3.0-or-later (the program); the IPA is its output')).toEqual([
      { text: 'GPL-3.0-or-later', url: 'https://www.gnu.org/licenses/gpl-3.0.html' },
    ])
    expect(links('LGPL 2.1 or later')).toMatchObject([{ text: 'LGPL 2.1 or later' }])
    expect(links('CC BY-SA 4.0 / GFDL')).toMatchObject([{ text: 'CC BY-SA 4.0' }])
    expect(links('CC BY (downloadable corpora; no version given)')).toEqual([])
  })

  test('links the addresses a license asks to link to, without the full stop after them', () => {
    expect(
      links('Non-commercial use (OpenSubtitles terms); please link to https://www.opensubtitles.org/ as the source'),
    ).toEqual([{ text: 'https://www.opensubtitles.org/', url: 'https://www.opensubtitles.org/' }])
    expect(links('Terms: https://wortschatz.uni-leipzig.de/en/usage. Checked 2026-10-14')).toEqual([
      { text: 'https://wortschatz.uni-leipzig.de/en/usage', url: 'https://wortschatz.uni-leipzig.de/en/usage' },
    ])
  })

  test('an address alone is no deed', () => {
    expect(licenseDeed('https://example.org/terms')).toBeNull()
  })
})
