import { describe, expect, test } from 'vitest'

import { importFingerprint } from './fingerprint'

describe('import fingerprint', () => {
  test('is the same for the same values in another key order, as jsonb gives them back', () => {
    const written = { explanation: { root: { children: [{ text: 'a', type: 'text' }], type: 'root' } }, rank: 1 }
    const readBack = { rank: 1, explanation: { root: { type: 'root', children: [{ type: 'text', text: 'a' }] } } }

    expect(importFingerprint(readBack)).toBe(importFingerprint(written))
  })

  test('differs when a value, the order of a list or a nested value differs', () => {
    const base = importFingerprint({ terms: ['man', 'husband'], rank: 1, note: { text: 'a' } })

    expect(importFingerprint({ terms: ['man', 'husband'], rank: 2, note: { text: 'a' } })).not.toBe(base)
    expect(importFingerprint({ terms: ['husband', 'man'], rank: 1, note: { text: 'a' } })).not.toBe(base)
    expect(importFingerprint({ terms: ['man', 'husband'], rank: 1, note: { text: 'b' } })).not.toBe(base)
  })

  test('treats an absent value like null, as a column read back from Postgres', () => {
    expect(importFingerprint({ gender: null, rank: 1 })).toBe(importFingerprint({ gender: undefined, rank: 1 }))
  })
})
