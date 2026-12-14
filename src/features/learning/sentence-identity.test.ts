import { describe, expect, test } from 'vitest'

import { sentenceIdentity } from './shared-sentences'

describe("a sentence's identity (#88)", () => {
  test('is its German text in NFC, trimmed, its whitespace collapsed; case and punctuation kept', () => {
    expect(sentenceIdentity('  Das ist\u00a0 schön.\n')).toBe('Das ist schön.')
    // "ö" as o + combining diaeresis is the same sentence.
    expect(sentenceIdentity('Das ist scho\u0308n.')).toBe(sentenceIdentity('Das ist schön.'))
    expect(sentenceIdentity('das ist schön.')).not.toBe(sentenceIdentity('Das ist schön.'))
    expect(sentenceIdentity('Das ist schön!')).not.toBe(sentenceIdentity('Das ist schön.'))
  })
})
