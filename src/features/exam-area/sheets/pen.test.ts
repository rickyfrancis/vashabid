import { describe, expect, test } from 'vitest'

import { boxState, cleanMark, tapBox, unmarked } from './pen'

describe('the pen', () => {
  test('crosses a box of a question without an answer', () => {
    expect(tapBox(1, unmarked, 'b')).toEqual({ answer: 'b', filled: [], unsure: false })
  })

  test('fills in the wrong box in full when another is crossed', () => {
    const b = tapBox(1, unmarked, 'b')!
    expect(tapBox(1, b, 'c')).toEqual({ answer: 'c', filled: ['b'], unsure: false })
  })

  test('fills in the crossed box itself when it is tapped again, which leaves no answer', () => {
    expect(tapBox(1, tapBox(1, unmarked, 'a')!, 'a')).toEqual({ answer: null, filled: ['a'], unsure: false })
  })

  test('can not cross a box that was filled in', () => {
    const mark = { answer: 'c', filled: ['a'], unsure: false }
    expect(tapBox(1, mark, 'a')).toBeNull()
    expect(boxState(mark, 'a')).toBe('filled')
    expect(boxState(mark, 'b')).toBe('empty')
    expect(boxState(mark, 'c')).toBe('crossed')
  })

  test('takes no box the question does not have', () => {
    expect(tapBox(1, unmarked, 'd')).toBeNull()
    expect(tapBox(10, unmarked, 'a')).toBeNull()
    expect(tapBox(46, unmarked, 'a')).toBeNull()
  })

  test('keeps the unsure flag, and gives the mark before to undo with', () => {
    const before = { answer: 'a', filled: [], unsure: true }
    const after = tapBox(1, before, 'b')
    expect(after).toEqual({ answer: 'b', filled: ['a'], unsure: true })
    // The undo is the mark as it was: the change does not touch it.
    expect(before).toEqual({ answer: 'a', filled: [], unsure: true })
  })
})

/** Seconds into the video of a YouTube test (#257); null while its player is not running. */
describe('the moment in the video', () => {
  test('is kept with the box that is crossed, and anew with the next', () => {
    const b = tapBox(1, unmarked, 'b', 95)!
    expect(b).toEqual({ answer: 'b', filled: [], unsure: false, videoAt: 95 })
    expect(tapBox(1, b, 'c', 130)).toEqual({ answer: 'c', filled: ['b'], unsure: false, videoAt: 130 })
  })

  test('stays as it was where the player is not running', () => {
    const b = tapBox(1, unmarked, 'b', 95)!
    expect(tapBox(1, b, 'c', null)).toEqual({ answer: 'c', filled: ['b'], unsure: false, videoAt: 95 })
    expect(tapBox(1, unmarked, 'b', null)).toEqual({ answer: 'b', filled: [], unsure: false })
  })

  test('is taken from the browser as whole seconds, and left out where it is none', () => {
    const mark = { answer: 'b', filled: [], unsure: false }
    expect(cleanMark(1, { ...mark, videoAt: 0 })).toEqual({ ...mark, videoAt: 0 })
    expect(cleanMark(1, { ...mark, videoAt: 5400 })).toEqual({ ...mark, videoAt: 5400 })
    for (const videoAt of [-1, 1.5, '12', null, 100_000, Number.NaN]) expect(cleanMark(1, { ...mark, videoAt })).toEqual(mark)
  })
})

describe('a mark as the browser sends it', () => {
  test('is taken where it has the shape the pen makes, with letters of that question only', () => {
    expect(cleanMark(1, { answer: 'b', filled: ['c', 'a'], unsure: true })).toEqual({ answer: 'b', filled: ['a', 'c'], unsure: true })
    expect(cleanMark(26, { answer: null, filled: ['x'], unsure: false })).toEqual({ answer: null, filled: ['x'], unsure: false })
    // History is not checked: an undo can take a filled box back.
    expect(cleanMark(10, { answer: null, filled: [], unsure: false })).toEqual({ answer: null, filled: [], unsure: false })
  })

  test.each([
    ['a letter the question does not have', { answer: 'd', filled: [], unsure: false }],
    ['a filled letter the question does not have', { answer: 'a', filled: ['richtig'], unsure: false }],
    ['a box both crossed and filled', { answer: 'a', filled: ['a'], unsure: false }],
    ['a filled box twice', { answer: null, filled: ['a', 'a'], unsure: false }],
    ['no list of filled boxes', { answer: 'a', unsure: false }],
    ['no flag', { answer: 'a', filled: [] }],
    ['something else', 'a'],
    ['nothing', null],
  ])('is refused with %s', (_what, sent) => {
    expect(cleanMark(1, sent)).toBeNull()
  })

  test('is refused for a number the sheet does not have', () => {
    expect(cleanMark(46, unmarked)).toBeNull()
  })
})
