import { describe, expect, test } from 'vitest'

import { hidesExample, isHiddenWord, withoutHiddenWords } from './hidden-words'

describe('isHiddenWord', () => {
  test('hides a word labelled vulgar or offensive', () => {
    expect(isHiddenWord({ usageLabels: ['colloquial', 'vulgar'] })).toBe(true)
    expect(isHiddenWord({ usageLabels: ['offensive'] })).toBe(true)
  })

  test('hides a word when any one of its meanings is vulgar or offensive', () => {
    expect(
      isHiddenWord({
        meanings: [{ usageLabels: [] }, { usageLabels: ['offensive'] }],
        usageLabels: [],
      }),
    ).toBe(true)
    expect(
      isHiddenWord({ meanings: [{ usageLabels: ['vulgar'] }], usageLabels: null }),
    ).toBe(true)
  })

  test('keeps words with other usage labels, or none', () => {
    expect(
      isHiddenWord({
        meanings: [{ usageLabels: ['colloquial'] }, { usageLabels: null }],
        usageLabels: ['derogatory', 'impolite', 'slang'],
      }),
    ).toBe(false)
    expect(isHiddenWord({})).toBe(false)
  })
})

describe('withoutHiddenWords', () => {
  const words = [
    { slug: 'das-haus', usageLabels: [] },
    { meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-mist' },
    { slug: 'scheisse', usageLabels: ['vulgar'] },
  ]

  test('with the option on, leaves out the hidden words', () => {
    expect(
      withoutHiddenWords(words, { hideVulgarAndOffensiveWords: true }).map(
        (word) => word.slug,
      ),
    ).toEqual(['das-haus'])
  })

  test('with the option off, keeps the list exactly as it was', () => {
    expect(withoutHiddenWords(words, { hideVulgarAndOffensiveWords: false })).toBe(
      words,
    )
  })
})

describe('hidesExample', () => {
  const hidden = { usageLabels: ['vulgar'] }
  const plain = { usageLabels: ['colloquial'] }

  test('with the option on, hides an example that contains a hidden word', () => {
    expect(hidesExample([plain, hidden], { hideVulgarAndOffensiveWords: true })).toBe(
      true,
    )
    expect(hidesExample([plain], { hideVulgarAndOffensiveWords: true })).toBe(false)
  })

  test('with the option off, hides nothing', () => {
    expect(hidesExample([hidden], { hideVulgarAndOffensiveWords: false })).toBe(false)
  })
})
