import { describe, expect, test } from 'vitest'

import { fixtureLetters } from '../fixture'
import { assembleItems, checkPlaced, shuffle } from './assemble'

const letter = fixtureLetters[0]

describe('the sentences to assemble', () => {
  test('are the opening, the points and the closing in the letter order, each with its place', () => {
    expect(assembleItems(letter).map(({ id, place }) => `${id}:${place}`)).toEqual([
      'o1:opening', 'p1a:1', 'p1b:1', 'p2a:2', 'p3a:3', 'p3b:3', 'p4a:4', 'c1:closing',
    ])
  })

  test('are shuffled by the given source of luck, keeping every sentence', () => {
    const items = assembleItems(letter)
    expect(shuffle(items, () => 0).map(({ id }) => id)).toEqual(['p1a', 'p1b', 'p2a', 'p3a', 'p3b', 'p4a', 'c1', 'o1'])
    expect(shuffle(items, () => 0.999).map(({ id }) => id)).toEqual(items.map(({ id }) => id))
    expect(shuffle(items, Math.random).map(({ id }) => id).sort()).toEqual(items.map(({ id }) => id).sort())
  })
})

describe('checking what was placed', () => {
  const items = assembleItems(letter)
  test('a sentence in its place is right, one in another place is wrong and says where it belongs', () => {
    const result = checkPlaced(items, { 1: ['p1a'], 2: ['p1b'], opening: ['o1'] })
    expect(result.find(({ id }) => id === 'p1a')).toMatchObject({ right: true })
    expect(result.find(({ id }) => id === 'p1b')).toMatchObject({ reason: 'place', right: false, belongsIn: 1 })
    expect(result.find(({ id }) => id === 'p4a')).toMatchObject({ reason: 'not-placed', right: false, belongsIn: 4 })
  })

  test('in a place, sentences must follow the letter order; the one that comes too late is wrong', () => {
    const result = checkPlaced(items, { 1: ['p1b', 'p1a'] })
    expect(result.find(({ id }) => id === 'p1b')).toMatchObject({ right: true })
    expect(result.find(({ id }) => id === 'p1a')).toMatchObject({ reason: 'order', right: false })
  })

  test('the order counts only among the sentences placed, so a sentence placed alone is right', () => {
    expect(checkPlaced(items, { 3: ['p3b'] }).find(({ id }) => id === 'p3b')).toMatchObject({ right: true })
  })
})
