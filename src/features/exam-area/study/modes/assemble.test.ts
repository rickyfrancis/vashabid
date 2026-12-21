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
  const verdictOf = (result: ReturnType<typeof checkPlaced>, id: string) => result.find((each) => each.id === id)

  test('a sentence in its place is right, one in another place is wrong and says where it belongs', () => {
    const result = checkPlaced(items, { 1: ['p1a'], 2: ['p1b'], opening: ['o1'] })
    expect(verdictOf(result, 'p1a')).toMatchObject({ right: true })
    expect(verdictOf(result, 'p1b')).toMatchObject({ belongsIn: 1, reason: 'place', right: false })
  })

  test('judges only what is placed, so nothing is given away about the rest', () => {
    expect(checkPlaced(items, {})).toEqual([])
    expect(checkPlaced(items, { 1: ['p1a'] }).map(({ id }) => id)).toEqual(['p1a'])
  })

  test('in a place, sentences must follow the letter order; the one that comes too late is wrong', () => {
    const result = checkPlaced(items, { 1: ['p1b', 'p1a'] })
    expect(result.filter(({ right }) => !right)).toHaveLength(1)
  })

  test('the order counts only among the sentences placed, so a sentence placed alone is right', () => {
    expect(verdictOf(checkPlaced(items, { 3: ['p3b'] }), 'p3b')).toMatchObject({ right: true })
  })

  test('a sentence of another point in the place does not make a right one wrong in order', () => {
    const result = checkPlaced(items, { 1: ['p2a', 'p1a'] })
    expect(verdictOf(result, 'p2a')).toMatchObject({ reason: 'place', right: false })
    expect(verdictOf(result, 'p1a')).toMatchObject({ right: true })
  })

  test('marks the fewest sentences that must move, and names the right position', () => {
    const three = ['a', 'b', 'c'].map((id) => ({ german: `Satz ${id}.`, id, place: 1 as const }))
    const result = checkPlaced(three, { 1: ['c', 'a', 'b'] })
    expect(result.filter(({ right }) => !right).map(({ id }) => id)).toEqual(['c'])
    expect(verdictOf(result, 'c')).toMatchObject({ position: { n: 3, of: 3 }, reason: 'order', right: false })
  })

  test('two sentences with the same words are not told apart', () => {
    const twins = [
      { german: 'Vielen Dank.', id: 'x', place: 1 as const },
      { german: 'Vielen Dank.', id: 'y', place: 2 as const },
    ]
    expect(checkPlaced(twins, { 1: ['y'], 2: ['x'] }).every(({ right }) => right)).toBe(true)
  })

  test('twins in the same place are each right, whichever way round they are placed', () => {
    const twins = [
      { german: 'Vielen Dank.', id: 'a', place: 1 as const },
      { german: 'Vielen Dank.', id: 'b', place: 1 as const },
      { german: 'Auf Wiedersehen.', id: 'c', place: 1 as const },
    ]
    for (const order of [['a', 'b', 'c'], ['b', 'a', 'c']]) {
      expect(checkPlaced(twins, { 1: order }).every(({ right }) => right), order.join()).toBe(true)
    }
  })

  test('twins that belong to different places, both put in one of them, give "wrong place" for the one that belongs elsewhere', () => {
    const twins = [
      { german: 'Vielen Dank.', id: 'x', place: 1 as const },
      { german: 'Vielen Dank.', id: 'y', place: 2 as const },
    ]
    const result = checkPlaced(twins, { 1: ['x', 'y'] })
    expect(verdictOf(result, 'x')).toMatchObject({ right: true })
    expect(verdictOf(result, 'y')).toMatchObject({ belongsIn: 2, reason: 'place', right: false })
  })
})
