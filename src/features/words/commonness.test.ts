import { describe, expect, test } from 'vitest'

import { toUsedIn } from './commonness'

describe('how common a word is', () => {
  test.each([
    [58862, 'very-common'],
    [100, 'very-common'],
    [99.9, 'common'],
    [10, 'common'],
    [9.9, 'less-common'],
    [1, 'less-common'],
    [0.99, 'rare'],
    [0, 'rare'],
  ] as const)('%s uses per million words are %s', (perMillion, commonness) => {
    expect(toUsedIn({ spokenPerMillion: perMillion, writtenPerMillion: 5 })).toEqual({ spoken: commonness, written: 'less-common' })
    expect(toUsedIn({ spokenPerMillion: 5, writtenPerMillion: perMillion })).toEqual({ spoken: 'less-common', written: commonness })
  })

  test.each([
    ['no figures', undefined],
    ['only one of the two', { spokenPerMillion: 5 }],
    ['an empty figure', { spokenPerMillion: 5, writtenPerMillion: null }],
  ])('is not said with %s', (_, measures) => {
    expect(toUsedIn(measures)).toBeNull()
  })
})
