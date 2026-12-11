// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const schoen: WorterWordRow = {
  audio_url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/63/De-schön.ogg/De-schön.ogg.mp3',
  batch: 1,
  cefr: 'A1',
  display: 'schön',
  dwds_url: 'https://www.dwds.de/wb/sch%C3%B6n',
  hyphenation: 'schön',
  ipa: ' [ʃøːn] ',
  lemma: 'schön',
  pos: 'adjective',
  rank: 100,
}
const alle: WorterWordRow = {
  audio_url: null,
  batch: 1,
  cefr: 'A1',
  display: 'alle / alles',
  dwds_url: 'https://www.dwds.de/wb/alle#2',
  hyphenation: 'al·le',
  ipa: '[ˈalə]',
  lemma: 'alle',
  pos: 'pronoun',
  rank: 30,
}
const okay: WorterWordRow = {
  article: 'das',
  batch: 70,
  cefr: 'B1',
  display: 'das Okay',
  gender: 'n',
  hyphenation: '  ',
  ipa: '',
  lemma: 'Okay',
  pos: 'noun',
  rank: 7000,
}

describe("prepare: a word's pronunciation and DWDS link", () => {
  test('carries IPA, hyphenation, the pronunciation recording and the DWDS link, trimmed; absent ones as null', () => {
    const databasePath = createWorterDatabase([alle, schoen, okay])

    const words = prepareBundle({ databasePath, source }).collections.words

    expect(words.find((word) => word.lemma === 'schön')).toMatchObject({
      pronunciation: {
        dwdsUrl: 'https://www.dwds.de/wb/sch%C3%B6n',
        hyphenation: 'schön',
        ipa: '[ʃøːn]',
        recordingUrl:
          'https://upload.wikimedia.org/wikipedia/commons/transcoded/6/63/De-schön.ogg/De-schön.ogg.mp3',
      },
    })
    expect(words.find((word) => word.lemma === 'alle')?.pronunciation).toEqual({
      dwdsUrl: 'https://www.dwds.de/wb/alle#2',
      hyphenation: 'al·le',
      ipa: '[ˈalə]',
      recordingUrl: null,
    })
    expect(words.find((word) => word.lemma === 'Okay')?.pronunciation).toEqual({
      dwdsUrl: null,
      hyphenation: null,
      ipa: null,
      recordingUrl: null,
    })
  })

  test('drops a recording or DWDS link that is not https', () => {
    const databasePath = createWorterDatabase([
      {
        ...schoen,
        audio_url: 'http://upload.wikimedia.org/De-schön.ogg.mp3',
        dwds_url: 'javascript:alert(1)',
      },
    ])

    expect(prepareBundle({ databasePath, source }).collections.words[0].pronunciation).toMatchObject({
      dwdsUrl: null,
      recordingUrl: null,
    })
  })
})
