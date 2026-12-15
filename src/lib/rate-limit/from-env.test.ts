import { describe, expect, test } from 'vitest'

import { positiveIntFromEnv } from './from-env'

describe('positiveIntFromEnv', () => {
  test.each([
    ['a plain integer', '25', 25],
    ['zero', '0', 0],
  ])('reads %s', (_label, value, expected) => {
    expect(positiveIntFromEnv(value, 10)).toBe(expected)
  })

  test.each([
    ['an unset variable', undefined],
    // `Number('')` is 0, which would silently block every submission.
    ['an empty variable', ''],
    ['a whitespace-only variable', '   '],
    ['a non-numeric value', 'lots'],
    ['a negative value', '-5'],
    ['a fractional value', '2.5'],
  ])('falls back for %s', (_label, value) => {
    expect(positiveIntFromEnv(value, 10)).toBe(10)
  })
})
