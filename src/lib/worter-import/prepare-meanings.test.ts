// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterSenseRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const machen: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'machen',
  english: '["do", "make"]',
  id: 41,
  lemma: 'machen',
  pos: 'verb',
  rank: 41,
}
const tun: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'tun',
  english: '["do"]',
  id: 49,
  lemma: 'tun',
  pos: 'verb',
  rank: 49,
}
const stift: WorterWordRow = {
  article: 'der',
  batch: 50,
  cefr: 'B1',
  display: 'der Stift',
  english: '["pen"]',
  gender: 'm',
  id: 4900,
  lemma: 'Stift',
  pos: 'noun',
  rank: 4900,
}

/** machen's first three senses as Wörter stores them (sort out of id order). */
const machenSenses: WorterSenseRow[] = [
  {
    definition_de: 'in einen bestimmten Zustand versetzen',
    english: '["make", "render"]',
    id: 334,
    sort: 1,
    source_sense: '1',
    word_id: 41,
  },
  {
    definition_de: 'tun, tätigen, handeln, ausführen, erledigen',
    english: '["do", "perform", "do"]',
    gloss_en: 'to do, perform, carry out (an action)',
    id: 333,
    sort: 0,
    source_sense: '4',
    usage: '[]',
    word_id: 41,
  },
  {
    definition_de: 'koten oder urinieren',
    id: 337,
    sort: 4,
    source_sense: '5',
    usage: '["euphemistic", "colloquial"]',
    word_id: 41,
  },
]

function meaningsOf(
  words: WorterWordRow[],
  senses: WorterSenseRow[],
  importKey: string,
) {
  const databasePath = createWorterDatabase(words, { senses })
  const word = prepareBundle({ databasePath, source }).collections.words.find(
    (candidate) => candidate.importKey === importKey,
  )
  if (!word) throw new Error(`No prepared word ${importKey}`)
  return word.meanings ?? []
}

describe('prepare: meanings', () => {
  test("lists a word's meanings in Wörter's order with definition, English terms and gloss, qualifier, usage labels and homograph", () => {
    const meanings = meaningsOf([machen], machenSenses, 'machen|verb')

    expect(
      meanings.map(({ meaningId: _meaningId, synonyms: _synonyms, ...meaning }) => meaning),
    ).toEqual([
      {
        definitionGerman: 'tun, tätigen, handeln, ausführen, erledigen',
        englishGloss: 'to do, perform, carry out (an action)',
        englishTerms: ['do', 'perform'],
        homograph: null,
        qualifier: null,
        usageLabels: [],
      },
      {
        definitionGerman: 'in einen bestimmten Zustand versetzen',
        englishGloss: null,
        englishTerms: ['make', 'render'],
        homograph: null,
        qualifier: null,
        usageLabels: [],
      },
      {
        definitionGerman: 'koten oder urinieren',
        englishGloss: null,
        englishTerms: [],
        homograph: null,
        qualifier: null,
        usageLabels: ['euphemistic', 'colloquial'],
      },
    ])
  })

  test('keeps the homograph and the qualifier of a meaning', () => {
    const meanings = meaningsOf(
      [stift],
      [
        { english: '["pen"]', homograph: 1, id: 1, qualifier: 'der Stift', sort: 0, source_sense: '1', word_id: 4900 },
        { english: '["foundation"]', homograph: 2, id: 2, qualifier: 'das Stift', sort: 1, source_sense: '1', word_id: 4900 },
      ],
      'Stift|noun',
    )

    expect(meanings.map((meaning) => [meaning.homograph, meaning.qualifier, meaning.englishTerms])).toEqual([
      [1, 'der Stift', ['pen']],
      [2, 'das Stift', ['foundation']],
    ])
  })

  test('maps usage labels with spaces and brackets to their kebab-case values', () => {
    const meanings = meaningsOf(
      [machen],
      [{ id: 1, sort: 0, source_sense: '1', usage: '["regional (GDR)", "Austrian"]', word_id: 41 }],
      'machen|verb',
    )

    expect(meanings[0].usageLabels).toEqual(['regional-gdr', 'austrian'])
  })

  test('stops on a meaning usage label Vashabid does not know', () => {
    expect(() =>
      meaningsOf(
        [machen],
        [{ id: 1, sort: 0, source_sense: '1', usage: '["poetic-ish"]', word_id: 41 }],
        'machen|verb',
      ),
    ).toThrow(/usage label "poetic-ish"/)
  })

  test('a word without senses has no meanings', () => {
    expect(meaningsOf([machen, tun], machenSenses, 'tun|verb')).toEqual([])
  })
})
