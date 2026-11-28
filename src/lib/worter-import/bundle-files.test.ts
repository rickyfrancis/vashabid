// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

import type { PreparedBundle } from './bundle'
import { readBundle, writeBundle } from './bundle-files'

const bundle: PreparedBundle = {
  collections: {
    'grammar-topics': [],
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
        rank: 2,
        slug: 'sein',
        usageLabels: [],
        wordType: 'verb',
      },
    ],
  },
  manifest: {
    counts: { 'grammar-topics': 0, words: 1 },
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

    expect(readdirSync(directory).sort()).toEqual(['grammar-topics.json', 'manifest.json', 'words.json'])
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
