// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload, type StoredDoc } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import type { PreparedGrammarTopic } from './grammar-topics'
import { loadReplacingSeedContent, seedGrammarTopicMapping } from './seed-replacement'

const machen: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['make', 'do'],
  gender: null,
  headword: 'machen',
  importKey: 'machen|verb',
  lemma: 'machen',
  rank: 41,
  slug: 'machen',
  usageLabels: [],
  wordType: 'verb',
}

function topic(importKey: string, englishTitle: string, prerequisites: string[] = []): PreparedGrammarTopic {
  return {
    category: null,
    cefrLevel: 'A1',
    conversionWarnings: [],
    englishTitle,
    explanations: [richTextParagraphs(englishTitle)],
    firstBatch: 1,
    importKey,
    links: [],
    name: englishTitle,
    order: 1,
    prerequisites,
    rule: null,
    sentenceShare: 1,
    slug: importKey,
    summary: englishTitle,
  }
}

const bundle: PreparedBundle = {
  collections: {
    'grammar-topics': [
      topic('noun-gender', 'Noun gender'),
      topic('articles', 'Definite and indefinite articles', ['noun-gender']),
      topic('perfekt-haben', 'Perfekt with haben'),
      topic('perfekt-sein', 'Perfekt with sein', ['perfekt-haben']),
    ],
    words: [machen],
  },
  manifest: {
    counts: { 'grammar-topics': 4, words: 1 },
    sourceSha256: 'd'.repeat(64),
    worterVersion: 'db-test',
  },
}

/** A database seeded before the Wörter import: old seed words and topics, one scenario. */
function seededBeforeTheImport() {
  const words: StoredDoc[] = [
    { id: 1, slug: 'machen' },
    { id: 2, slug: 'der-termin' },
    { id: 3, importKey: 'Katze|noun', slug: 'die-katze' },
  ]
  const topics: StoredDoc[] = [
    { id: 11, slug: 'bestimmter-artikel' },
    { id: 12, slug: 'perfekt-mit-haben-und-sein' },
    { id: 13, slug: 'relativsaetze' },
    { id: 14, slug: 'my-own-topic' },
  ]
  const scenarios: StoredDoc[] = [
    {
      _status: 'published',
      id: 21,
      keyVocabulary: [1, 2, 3],
      relatedGrammarTopics: [11, 12, 13, 14],
      slug: 'termin-beim-arzt',
      title: 'Termin beim Arzt',
    },
  ]
  return createFakePayload({ 'grammar-topics': topics, scenarios, words })
}

function idOf(fake: ReturnType<typeof createFakePayload>, collection: string, importKey: string): number {
  const doc = fake.docs(collection).find((candidate) => candidate.importKey === importKey)
  if (!doc) throw new Error(`No ${collection} ${importKey}`)
  return doc.id
}

describe('replacing the seed content with the Wörter import', () => {
  test('maps every old seed grammar topic to the Wörter topics with the same subject', () => {
    expect(seedGrammarTopicMapping).toEqual({
      'bestimmter-artikel': ['articles'],
      'der-akkusativ': ['accusative'],
      modalverben: ['modal-verbs'],
      'perfekt-mit-haben-und-sein': ['perfekt-haben', 'perfekt-sein'],
      personalpronomen: ['personal-pronouns'],
      'praesens-regelmaessige-verben': ['present-regular'],
      relativsaetze: ['relative-clauses'],
      'trennbare-verben': ['separable-verbs'],
    })
  })

  test('relinks the seed scenarios: words by headword slug, grammar through the mapping', async () => {
    const fake = seededBeforeTheImport()

    await loadReplacingSeedContent(fake.payload, bundle)

    const [scenario] = fake.docs('scenarios')
    expect(scenario.keyVocabulary).toEqual([idOf(fake, 'words', 'machen|verb'), 3])
    expect(scenario.relatedGrammarTopics).toEqual([
      idOf(fake, 'grammar-topics', 'articles'),
      idOf(fake, 'grammar-topics', 'perfekt-haben'),
      idOf(fake, 'grammar-topics', 'perfekt-sein'),
      14,
    ])
  })

  test('drops the links that find no match and lists them on the import run', async () => {
    const fake = seededBeforeTheImport()

    const { importRun } = await loadReplacingSeedContent(fake.payload, bundle)

    expect(importRun.warnings).toEqual([
      {
        document: { relationTo: 'scenarios', value: 21 },
        kind: 'scenario-link',
        message: 'Dropped the link to the word der-termin: no imported word has this slug',
        title: 'Termin beim Arzt',
      },
      {
        document: { relationTo: 'scenarios', value: 21 },
        kind: 'scenario-link',
        message: 'Dropped the link to the grammar topic relativsaetze: the Wörter topic relative-clauses is not imported',
        title: 'Termin beim Arzt',
      },
    ])
  })

  test('replaces the old seed words and grammar topics, never imported or hand-written ones', async () => {
    const fake = seededBeforeTheImport()

    const { removedSeedWords } = await loadReplacingSeedContent(fake.payload, bundle)

    expect(removedSeedWords).toEqual(['der-termin', 'machen'])
    expect(fake.docs('grammar-topics').map((doc) => doc.slug).sort()).toEqual([
      'articles',
      'my-own-topic',
      'noun-gender',
      'perfekt-haben',
      'perfekt-sein',
    ])
  })

  test('changes nothing the second time', async () => {
    const fake = seededBeforeTheImport()
    await loadReplacingSeedContent(fake.payload, bundle)
    fake.spies.update.mockClear()
    fake.spies.delete.mockClear()

    const { importRun } = await loadReplacingSeedContent(fake.payload, bundle)

    expect(importRun.warnings).toEqual([])
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('grammar-topics')).toHaveLength(5)
  })
})
