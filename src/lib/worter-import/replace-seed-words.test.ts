// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { legacySeedWordSlugs, replaceSeedWords } from './replace-seed-words'

describe('replacing the seed words', () => {
  test('names the ten hand-written seed words the Wörter import replaces', () => {
    expect([...legacySeedWordSlugs].sort()).toEqual([
      'arbeiten',
      'das-brot',
      'der-artikel',
      'der-bahnhof',
      'der-termin',
      'essen',
      'lernen',
      'machen',
      'reisen',
      'trinken',
    ])
  })

  test('deletes the old seed words but no imported word and no other hand-written word', async () => {
    const fake = createFakePayload({
      words: [
        { id: 1, slug: 'machen' },
        { id: 2, slug: 'der-termin' },
        { id: 3, importKey: 'essen|verb', slug: 'essen' },
        { id: 4, slug: 'die-katze' },
      ],
    })

    const removed = await replaceSeedWords(fake.payload)

    expect(removed).toEqual(['der-termin', 'machen'])
    expect(fake.docs('words').map((word) => word.slug).sort()).toEqual(['die-katze', 'essen'])
    expect(fake.spies.delete).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'words', overrideAccess: true }),
    )
  })
})
