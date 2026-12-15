// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

import { noWordMeasures } from './word-measures'
import type { PreparedBundle } from './bundle'
import { readBundle, writeBundle } from './bundle-files'

const bundle: PreparedBundle = {
  collections: {
    'gender-rules': [
      {
        article: 'die',
        ending: '-ung',
        examples: 'die Ordnung, die Ahnung',
        exceptionsExample: null,
        families: 1838,
        familyExceptions: 8,
        importKey: '-ung',
        listedOnWikipedia: true,
        listWordExceptions: 0,
        listWords: 570,
        note: null,
        nouns: 5332,
        reliability: 0.996,
        typeReliability: 0.998,
      },
    ],
    'grammar-topics': [],
    'grammar-exercises': [],
    'grammar-mistakes': [],
    'learner-errors': [],
    'false-friends': [],
    'topic-tags': [],
    'reading-pool': [],
    'graded-input-links': [],
    phrases: [],
    examples: [
      {
        allWordsMaxBatch: null,
        englishTranslation: 'I am.',
        germanSentence: 'Ich bin.',
        grammarTopic: null,
        grammarTopics: [],
        importKey: 'sein|verb|Ich bin.',
        kind: 'learner-sentence',
        meaningId: null,
        newsArticleUrl: null,
        newsDate: null,
        order: 0,
        otherWordsMaxBatch: 1,
        recordingUrl: null,
        unknownWords: 0,
        word: 'sein|verb',
      },
    ],
    words: [
      {
        batch: 1,
        cefrEstimated: false,
        cefrLevel: 'A1',
        englishTerms: ['be'],
        gender: null,
        headword: 'sein',
        importKey: 'sein|verb',
        lemma: 'sein',
        measures: noWordMeasures,
        rank: 2,
        slug: 'sein',
        usageLabels: [],
        wordType: 'verb',
      },
    ],
    batches: [
      {
        batch: 1,
        coverageSpoken: 61.7291,
        coverageWritten: 43.254,
        gainSpoken: 61.7291,
        gainWritten: 43.254,
        importKey: '1',
        words: 100,
      },
    ],
    sources: [
      {
        attribution: 'Tatoeba contributors',
        importKey: 'tatoeba',
        license: 'CC BY 2.0 FR',
        name: 'Tatoeba',
        order: 1,
        url: 'https://tatoeba.org/',
      },
    ],
  },
  globals: {
    'cefr-milestones': {
      importKey: 'cefr-milestones',
      milestones: [{ batch: 15, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 }],
    },
    'outside-links': {
      importKey: 'outside-links',
      templates: [
        {
          kind: 'dictionary',
          licenseNote: 'Not open (free to view)',
          name: 'DWDS',
          note: null,
          shown: true,
          urlPattern: 'https://www.dwds.de/wb/{w}',
        },
      ],
    },
  },
  manifest: {
    counts: { 'gender-rules': 1, 'topic-tags': 0, words: 1, batches: 1, 'grammar-topics': 0, 'grammar-exercises': 0, 'grammar-mistakes': 0, 'learner-errors': 0, 'false-friends': 0, examples: 1, 'reading-pool': 0, 'graded-input-links': 0, phrases: 0, sources: 1, 'cefr-milestones': 1, 'outside-links': 1 },
    sourceSha256: 'b'.repeat(64),
    worterVersion: 'db-test',
  },
}

function emptyDirectory(): string {
  return mkdtempSync(path.join(tmpdir(), 'worter-bundle-'))
}

describe('prepared bundle files', () => {
  test('one JSON file per target collection plus the manifest, read back unchanged', () => {
    const directory = emptyDirectory()

    writeBundle(directory, bundle)

    expect(readdirSync(directory).sort()).toEqual([
      'batches.json',
      'cefr-milestones.json',
      'examples.json',
      'false-friends.json',
      'gender-rules.json',
      'graded-input-links.json',
      'grammar-exercises.json',
      'grammar-mistakes.json',
      'grammar-topics.json',
      'learner-errors.json',
      'manifest.json',
      'outside-links.json',
      'phrases.json',
      'reading-pool.json',
      'sources.json',
      'topic-tags.json',
      'words.json',
    ])
    expect(JSON.parse(readFileSync(path.join(directory, 'manifest.json'), 'utf8'))).toEqual(
      bundle.manifest,
    )
    expect(readBundle(directory)).toEqual(bundle)
  })

  test('refuses a bundle whose rows do not match its manifest counts', () => {
    const directory = emptyDirectory()
    writeBundle(directory, bundle)
    writeFileSync(path.join(directory, 'words.json'), '[]')

    expect(() => readBundle(directory)).toThrow(/words: 0 rows, manifest says 1/)
  })
})
