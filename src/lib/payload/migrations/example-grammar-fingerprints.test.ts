import { describe, expect, test } from 'vitest'

import { importedExamples } from '../../worter-import/examples'
import { importFingerprintOf } from '../../worter-import/imported-collection'
import { importFingerprint } from '../../worter-import/fingerprint'
import { planFingerprintsWithoutGrammar } from './example-grammar-fingerprints'

/** A word example as Payload reads it back, with the grammar topics in it (#31). */
const stored = {
  english: { translation: 'I see the dog.' },
  germanSentence: 'Ich sehe den Hund.',
  grammarTopic: null,
  grammarTopics: [1, 14],
  id: 7,
  importKey: 'sehen|verb|learner-sentence|Ich sehe den Hund.',
  kind: 'learner-sentence',
  meaningId: null,
  news: { articleUrl: null, date: null },
  order: 0,
  recordingUrl: null,
  scores: { allWordsMaxBatch: null, otherWordsMaxBatch: 1, unknownWords: 0 },
  word: 60,
}
const imported = { ...stored, ...importFingerprintOf(importedExamples, stored) }

/** The fingerprint #23's code (main before #31) takes of the same example: its fields, literally. */
const fields23 = {
  englishTranslation: 'I see the dog.',
  germanSentence: 'Ich sehe den Hund.',
  kind: 'learner-sentence',
  meaningId: null,
  newsArticleUrl: null,
  newsDate: null,
  order: 0,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  unknownWords: 0,
  word: 60,
}

describe('rolling back #31: fingerprints without the grammar fields', () => {
  test("an unedited example gets the fingerprint #23's code takes of it, over #23's fields", () => {
    expect(planFingerprintsWithoutGrammar([imported])).toEqual([
      {
        id: 7,
        importFingerprint: importFingerprint(fields23),
        importFingerprintFields: Object.keys(fields23).sort(),
        previousFingerprint: imported.importFingerprint,
      },
    ])
  })

  test('an edited example keeps its fingerprint: it is still edited', () => {
    expect(planFingerprintsWithoutGrammar([{ ...imported, grammarTopics: [14] }])).toEqual([])
    expect(planFingerprintsWithoutGrammar([{ ...imported, _status: 'draft' }])).toEqual([])
  })

  test("one whose fingerprint covers no grammar field, a grammar example, or one written in Vashabid is left alone", () => {
    const before31 = {
      ...stored,
      grammarTopics: [],
      importFingerprint: importFingerprint(fields23),
      importFingerprintFields: Object.keys(fields23).sort(),
    }
    const grammarOwned = { ...stored, grammarTopic: 1, word: null }
    // Deleted by the rollback anyway.
    const grammarExample = { ...grammarOwned, ...importFingerprintOf(importedExamples, grammarOwned) }
    const vashabid = { ...stored, importKey: null }

    expect(planFingerprintsWithoutGrammar([before31, grammarExample, vashabid])).toEqual([])
  })
})
