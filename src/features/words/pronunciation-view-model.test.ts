import type { Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'hear' }] },
    headword: 'hören',
    id: 77,
    importKey: 'hören|verb',
    lemma: 'hören',
    lifecycleStatus: 'active',
    slug: 'hoeren',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

const detail = (overrides: Partial<Word>) => new WordService().toDetailPage(word(overrides), [], [])

describe("the word page's pronunciation and DWDS link (#28)", () => {
  test('carries the IPA, the hyphenation, the pronunciation recording and the DWDS link, trimmed', () => {
    expect(
      detail({
        dwdsUrl: ' https://www.dwds.de/wb/h%C3%B6ren ',
        hyphenation: ' hö·ren ',
        ipa: ' [ˈhøːʁən] ',
        recordingUrl: ' https://upload.wikimedia.org/De-hören.ogg.mp3 ',
      }),
    ).toMatchObject({
      dwdsUrl: 'https://www.dwds.de/wb/h%C3%B6ren',
      pronunciation: {
        hyphenation: 'hö·ren',
        ipa: '[ˈhøːʁən]',
        recordingUrl: 'https://upload.wikimedia.org/De-hören.ogg.mp3',
      },
    })
  })

  test('a word without them has none; a link that is not https is never played or opened', () => {
    expect(detail({})).toMatchObject({
      dwdsUrl: null,
      pronunciation: { hyphenation: null, ipa: null, recordingUrl: null },
    })
    expect(
      detail({ dwdsUrl: 'javascript:alert(1)', recordingUrl: 'http://upload.wikimedia.org/De-hören.ogg.mp3' }),
    ).toMatchObject({ dwdsUrl: null, pronunciation: { recordingUrl: null } })
  })

  describe("the recording's Wikimedia Commons file page (#54)", () => {
    const commons = 'https://upload.wikimedia.org/wikipedia/commons'
    const filePage = (recordingUrl: string) => detail({ recordingUrl })?.pronunciation.commonsFileUrl

    test.each([
      [`${commons}/transcoded/5/53/De-der.ogg/De-der.ogg.mp3`, 'https://commons.wikimedia.org/wiki/File:De-der.ogg'],
      // The original file, not a transcoded copy.
      [`${commons}/5/53/De-der.ogg`, 'https://commons.wikimedia.org/wiki/File:De-der.ogg'],
      // Encoded or not, the name is encoded once.
      [
        `${commons}/transcoded/6/63/De-sch%C3%B6n.ogg/De-sch%C3%B6n.ogg.mp3`,
        'https://commons.wikimedia.org/wiki/File:De-sch%C3%B6n.ogg',
      ],
      [
        `${commons}/transcoded/6/63/De-schön.ogg/De-schön.ogg.mp3`,
        'https://commons.wikimedia.org/wiki/File:De-sch%C3%B6n.ogg',
      ],
      [
        `${commons}/transcoded/8/8b/LL-Q188_(deu)-Lucas_Werkmeister-wann.wav/LL-Q188_(deu)-Lucas_Werkmeister-wann.wav.mp3`,
        'https://commons.wikimedia.org/wiki/File:LL-Q188_(deu)-Lucas_Werkmeister-wann.wav',
      ],
      [`${commons}/a/ab/De-was%3F.ogg`, 'https://commons.wikimedia.org/wiki/File:De-was%3F.ogg'],
    ])('%s is on %s', (recordingUrl, page) => {
      expect(filePage(recordingUrl)).toBe(page)
    })

    test.each([
      'https://example.org/wikipedia/commons/5/53/De-der.ogg',
      'https://upload.wikimedia.org/wikipedia/de/5/53/De-der.ogg',
      `${commons}/De-der.ogg`,
      `${commons}/5/63/De-der.ogg`,
      `${commons}/thumb/5/53/De-der.ogg/De-der.ogg.png`,
      `${commons}/transcoded/5/53/De-der.ogg`,
      `${commons}/transcoded/5/53/De-der.ogg/De-die.ogg.mp3`,
      `${commons}/5/53/De-der%E0%A4%A.ogg`,
      `${commons}/5/53/`,
    ])('a link of another shape has none: %s', (recordingUrl) => {
      const pronunciation = detail({ recordingUrl })?.pronunciation
      expect(pronunciation?.recordingUrl).toBe(recordingUrl)
      expect(pronunciation?.commonsFileUrl).toBeNull()
    })

    test('a word without a recording has none', () => {
      expect(detail({})?.pronunciation.commonsFileUrl).toBeNull()
    })
  })
})
