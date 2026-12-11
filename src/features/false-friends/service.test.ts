import type { FalseFriend } from '@payload-types'
import { describe, expect, test } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { FalseFriendService } from './service'

let nextID = 1
function friend(overrides: Partial<FalseFriend> & Pick<FalseFriend, 'german'>): FalseFriend {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    id: nextID++,
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const also = friend({
  englishWordGerman: 'auch',
  example: 'Also haben wir uns für die Alternative entschieden.',
  german: 'also',
  means: 'thus; therefore; so',
  notMeans: 'also',
  word: 31,
})
const aktualisieren = friend({
  englishWordGerman: 'verwirklichen; realistisch darstellen',
  german: 'aktualisieren',
  means: 'update',
  notMeans: 'actualise|actualize',
})
const paragraph = friend({ german: 'Paragraph|Paragraf', means: 'section (of a law)', notMeans: 'paragraph' })
const aktuell = friend({ englishWordGerman: 'eigentlich', german: 'aktuell', means: 'current', notMeans: 'actual', word: 900 })
const ueberhaupt = friend({ german: 'überhaupt', means: 'at all', notMeans: 'overhaul' })
const advokat = friend({ german: 'Advokat', means: 'attorney; lawyer', notMeans: 'advocate', word: 7000 })
const umsatz = friend({ german: 'Umsatz', means: 'turnover', notMeans: 'upset' })

const words: SentenceWord[] = [
  { headword: 'also', id: 31, linkable: true, slug: 'also' },
  { headword: 'aktuell', id: 900, linkable: true, slug: 'aktuell' },
  // Archived: not linked.
  { headword: '', id: 7000, linkable: false, slug: '' },
]

function service(stored: FalseFriend[] = [umsatz, also, ueberhaupt, advokat, aktuell, aktualisieren, paragraph]) {
  return new FalseFriendService(
    { findPublished: async () => stored },
    { findByIDs: async (ids) => words.filter((word) => ids.includes(word.id)) },
  )
}

describe('FalseFriendService', () => {
  test('lists every false friend in German alphabetical order (umlauts with their vowel, case ignored)', async () => {
    const page = await service().getPage()

    expect(page.falseFriends.map((entry) => entry.german)).toEqual(['Advokat', 'aktualisieren', 'aktuell', 'also', 'Paragraph / Paragraf', 'überhaupt', 'Umsatz'])
  })

  test('each with what it means and does not mean, the English word’s German, an example and its word page', async () => {
    const page = await service().getPage()

    expect(page.falseFriends.find((entry) => entry.german === 'also')).toEqual({
      englishWordGerman: 'auch',
      example: 'Also haben wir uns für die Alternative entschieden.',
      german: 'also',
      id: also.id,
      means: 'thus; therefore; so',
      notMeans: 'also',
      wordSlug: 'also',
    })
    expect(page.falseFriends.find((entry) => entry.german === 'überhaupt')).toMatchObject({
      englishWordGerman: null,
      example: null,
      wordSlug: null,
    })
  })

  test("Wörter's alternatives (actualise|actualize) read as alternatives", async () => {
    const page = await service().getPage()

    expect(page.falseFriends.find((entry) => entry.german === 'aktualisieren')).toMatchObject({
      notMeans: 'actualise / actualize',
    })
    expect(page.falseFriends.map((entry) => entry.german)).toContain('Paragraph / Paragraf')
  })

  test('a word without a page (archived) is not linked', async () => {
    const page = await service().getPage()

    expect(page.falseFriends.find((entry) => entry.german === 'Advokat')).toMatchObject({ wordSlug: null })
  })
})
