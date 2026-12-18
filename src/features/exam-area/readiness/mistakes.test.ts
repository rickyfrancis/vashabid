import { describe, expect, test } from 'vitest'

import { frequentMistakes } from './mistakes'

const perfect = { name: 'Perfekt', slug: 'perfect' }
const articles = { name: 'Artikel', slug: 'articles' }
const cases = { name: 'Dativ', slug: 'dative' }

describe('frequent mistakes', () => {
  test('grammar topics that come back in letters and items, the most often first, each with its mistake cards', () => {
    const found = frequentMistakes({
      criteria: [],
      mistakeCards: new Map([[perfect.slug, 3]]),
      topics: [
        { source: 'letter', topic: perfect },
        { source: 'item', topic: articles },
        { source: 'item', topic: perfect },
        { source: 'letter', topic: perfect },
        { source: 'item', topic: articles },
        // Once is no pattern.
        { source: 'letter', topic: cases },
      ],
    })
    expect(found.topics).toEqual([
      { cards: 3, sources: ['letter', 'item'], times: 3, topic: perfect },
      { cards: 0, sources: ['item'], times: 2, topic: articles },
    ])
  })

  test('kinds: a criterion of Schreiben or Sprechen judged below B1 again and again', () => {
    const found = frequentMistakes({
      criteria: [
        { area: 'schreiben', belowB1: true, criterion: 'correctness' },
        { area: 'schreiben', belowB1: true, criterion: 'correctness' },
        { area: 'schreiben', belowB1: false, criterion: 'task' },
        { area: 'sprechen', belowB1: true, criterion: 'fluency' },
        { area: 'sprechen', belowB1: true, criterion: 'fluency' },
        { area: 'sprechen', belowB1: true, criterion: 'fluency' },
        { area: 'sprechen', belowB1: true, criterion: 'vocabulary' },
      ],
      mistakeCards: new Map(),
      topics: [],
    })
    expect(found.kinds).toEqual([
      { area: 'sprechen', criterion: 'fluency', times: 3 },
      { area: 'schreiben', criterion: 'correctness', times: 2 },
    ])
  })

  test('at most five topics', () => {
    const many = Array.from({ length: 7 }, (_, index) => ({ name: `T${index}`, slug: `t${index}` })).flatMap((topic) => [{ source: 'item' as const, topic }, { source: 'item' as const, topic }])
    expect(frequentMistakes({ criteria: [], mistakeCards: new Map(), topics: many }).topics).toHaveLength(5)
  })
})
