import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { conflictChanges } from './conflict-changes'

describe('conflict changes: what Wörter would change, field by field', () => {
  test('lists only the fields whose values differ, with the current and the incoming value', () => {
    expect(
      conflictChanges(
        { cefrLevel: 'A1', headword: 'der Mann', rank: 81 },
        { cefrLevel: 'A1', headword: 'der Mann', rank: 82 },
      ),
    ).toEqual([{ current: '81', incoming: '82', path: 'Rank' }])
  })

  test('shows a list of plain values as one value, and an empty one as a dash', () => {
    expect(
      conflictChanges(
        { englishTerms: ['man (adult male)'], usageLabels: [] },
        { englishTerms: ['man', 'husband', 'guy'], usageLabels: ['colloquial'] },
      ),
    ).toEqual([
      { current: 'man (adult male)', incoming: 'man, husband, guy', path: 'English terms' },
      { current: '—', incoming: 'colloquial', path: 'Usage labels' },
    ])
  })

  test('names a changed field inside groups and list rows by its path, rows counted from 1', () => {
    expect(
      conflictChanges(
        {
          measures: { frequency: 10, perMillion: 2 },
          meanings: [
            { definitionGerman: 'erwachsene männliche Person', englishTerms: ['man'] },
            { definitionGerman: 'Ehemann', englishTerms: ['husband'] },
          ],
        },
        {
          measures: { frequency: 12, perMillion: 2 },
          meanings: [
            { definitionGerman: 'erwachsene männliche Person', englishTerms: ['man'] },
            { definitionGerman: 'Ehemann', englishTerms: ['husband', 'spouse'] },
            { definitionGerman: 'Kerl', englishTerms: ['guy'] },
          ],
        },
      ),
    ).toEqual([
      { current: '10', incoming: '12', path: 'Measures › Frequency' },
      { current: 'husband', incoming: 'husband, spouse', path: 'Meanings 2 › English terms' },
      { current: '—', incoming: 'Kerl', path: 'Meanings 3 › Definition German' },
      { current: '—', incoming: 'guy', path: 'Meanings 3 › English terms' },
    ])
  })

  test('shows rich text as its text, and ignores key order', () => {
    expect(
      conflictChanges(
        { explanation: richTextParagraphs('Der Akkusativ.'), links: [{ label: 'a', url: 'u' }] },
        { explanation: richTextParagraphs('Der Akkusativ ist der vierte Fall.'), links: [{ url: 'u', label: 'a' }] },
      ),
    ).toEqual([{ current: 'Der Akkusativ.', incoming: 'Der Akkusativ ist der vierte Fall.', path: 'Explanation' }])
  })

  test('shows yes and no for a flag, and nothing when the values are the same', () => {
    expect(conflictChanges({ cefrEstimated: false }, { cefrEstimated: true })).toEqual([
      { current: 'no', incoming: 'yes', path: 'Cefr estimated' },
    ])
    expect(conflictChanges({ rank: 1, terms: ['a'] }, { rank: 1, terms: ['a'] })).toEqual([])
  })
})
