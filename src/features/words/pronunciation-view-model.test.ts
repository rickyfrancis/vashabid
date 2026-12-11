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
})
