import { describe, expect, test } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { detailedWordTypes, shownDetailedTypes } from './detailed-types'

describe('detailed word types (#236)', () => {
  test('a list that covers the main type is shown as it is', () => {
    expect(shownDetailedTypes('preposition', ['subjunktion', 'praeposition'])).toEqual(['subjunktion', 'praeposition'])
    expect(shownDetailedTypes('adverb', ['konjunktionaladverb'])).toEqual(['konjunktionaladverb'])
  })

  test('a list that leaves the main type out gets it first: gegen is not only a degree particle', () => {
    expect(shownDetailedTypes('preposition', ['gradpartikel'])).toEqual(['praeposition', 'gradpartikel'])
    expect(shownDetailedTypes('article-determiner', ['demonstrativpronomen'])).toEqual(['artikel', 'demonstrativpronomen'])
  })

  test('a word without detailed types shows none', () => {
    expect(shownDetailedTypes('noun', [])).toEqual([])
    expect(shownDetailedTypes('noun', null)).toEqual([])
  })

  test('every type has an English and a Bangla name', () => {
    for (const messages of [enMessages, bnMessages]) {
      expect(Object.keys(messages.DetailedWordTypes).sort()).toEqual([...detailedWordTypes].sort())
    }
  })
})
