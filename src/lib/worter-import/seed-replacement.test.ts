// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload, type StoredDoc } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import type { PreparedGrammarTopic } from './grammar-topics'
import { loadReplacingSeedContent, seedGrammarTopicMapping } from './seed-replacement'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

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
  measures: noWordMeasures,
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

const bundle: PreparedBundle = preparedBundle({
  'grammar-topics': [
      topic('noun-gender', 'Noun gender'),
      topic('articles', 'Definite and indefinite articles', ['noun-gender']),
      topic('perfekt-haben', 'Perfekt with haben'),
      topic('perfekt-sein', 'Perfekt with sein', ['perfekt-haben']),
  ],
  words: [machen],
})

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

describe('relinking scenarios edited during the import', () => {
  test('keeps a link an editor adds during the run, and never writes a scenario without old seed links', async () => {
    const fake = seededBeforeTheImport()
    await fake.payload.create({
      collection: 'scenarios',
      data: { _status: 'published', keyVocabulary: [3], relatedGrammarTopics: [14], slug: 'mein-szenario', title: 'Mein Szenario' } as never,
    })
    const ownScenario = fake.docs('scenarios').find((doc) => doc.slug === 'mein-szenario') as StoredDoc
    // While the words load, an editor adds a word to both scenarios. The old
    // seed words are already deleted, which in Postgres drops their links.
    const create = fake.spies.create.getMockImplementation()
    if (!create) throw new Error('fake create')
    fake.spies.create.mockImplementationOnce(async (args) => {
      await fake.payload.update({ collection: 'scenarios', data: { keyVocabulary: [3, 4] }, id: 21 })
      await fake.payload.update({ collection: 'scenarios', data: { keyVocabulary: [3, 4] }, id: ownScenario.id })
      return create(args)
    })

    await loadReplacingSeedContent(fake.payload, bundle)

    const scenario = (id: number) => fake.docs('scenarios').find((doc) => doc.id === id)
    expect(scenario(21)?.keyVocabulary).toEqual([idOf(fake, 'words', 'machen|verb'), 3, 4])
    expect(scenario(ownScenario.id)).toMatchObject({ keyVocabulary: [3, 4], relatedGrammarTopics: [14] })
    const importWrites = fake.spies.update.mock.calls.filter(
      ([args]) => args.collection === 'scenarios' && args.id === ownScenario.id && 'context' in args,
    )
    expect(importWrites).toEqual([])
  })

  test('relinks the published version and the draft of a scenario with a pending draft, publishing nothing', async () => {
    const fake = createFakePayload(
      {
        'grammar-topics': [{ id: 11, slug: 'bestimmter-artikel' }],
        scenarios: [
          {
            _status: 'published',
            id: 21,
            keyVocabulary: [1, 3],
            relatedGrammarTopics: [11],
            slug: 'termin-beim-arzt',
            title: 'Termin beim Arzt',
          },
        ],
        words: [
          { id: 1, slug: 'machen' },
          { id: 3, importKey: 'Katze|noun', slug: 'die-katze' },
        ],
      },
      { versioned: ['scenarios'] },
    )
    // An editor's unpublished draft: a new title.
    await fake.payload.update({
      collection: 'scenarios',
      data: { title: 'Termin beim Arzt (Entwurf)' },
      draft: true,
      id: 21,
    })

    await loadReplacingSeedContent(fake.payload, bundle)

    const relinked = {
      keyVocabulary: [idOf(fake, 'words', 'machen|verb'), 3],
      relatedGrammarTopics: [idOf(fake, 'grammar-topics', 'articles')],
    }
    expect(fake.docs('scenarios')[0]).toMatchObject({
      ...relinked,
      _status: 'published',
      title: 'Termin beim Arzt',
    })
    const draft = fake.versions('scenarios').filter((version) => version.parent === 21).at(-1)?.version
    expect(draft).toMatchObject({ ...relinked, _status: 'draft', title: 'Termin beim Arzt (Entwurf)' })
    expect(fake.spies.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'scenarios', draft: false }),
    )
  })
})

function seedWord(slug: string, rank: number): PreparedWord {
  return { ...machen, headword: slug, importKey: `${slug}|test`, lemma: slug, rank, slug }
}

const cafeBundle: PreparedBundle = preparedBundle({
  words: [seedWord('das-brot', 1), seedWord('trinken', 2), seedWord('essen', 3), seedWord('reisen', 4)],
})

/**
 * As in Postgres: deleting a word drops every scenario's link to it, in the
 * published document and in its versions.
 */
function cascadingWordDeletes(fake: ReturnType<typeof createFakePayload>): void {
  const remove = fake.spies.delete.getMockImplementation()
  if (!remove) throw new Error('fake delete')
  fake.spies.delete.mockImplementation(async (args) => {
    const result = await remove(args)
    if (args.collection !== 'words') return result
    const deleted = new Set(result.docs.map((doc) => doc.id))
    const scenarios = [...fake.docs('scenarios'), ...fake.versions('scenarios').map((row) => row.version)]
    for (const scenario of scenarios) {
      scenario.keyVocabulary = (scenario.keyVocabulary as number[]).filter((id) => !deleted.has(id))
    }
    return result
  })
}

/** A database seeded before the Wörter import, with one scenario linking to the given words. */
function seededScenario(keyVocabulary: number[]) {
  const fake = createFakePayload({
    scenarios: [
      { _status: 'published', id: 21, keyVocabulary, relatedGrammarTopics: [], slug: 'im-cafe-bestellen', title: 'Im Café bestellen' },
    ],
    words: [
      { id: 1, slug: 'das-brot' },
      { id: 2, slug: 'trinken' },
      { id: 3, slug: 'essen' },
      { id: 4, slug: 'reisen' },
      { id: 8, importKey: 'Kaffee|noun', slug: 'der-kaffee' },
      { id: 9, importKey: 'Tee|noun', slug: 'der-tee' },
    ],
  })
  cascadingWordDeletes(fake)
  return fake
}

describe('restoring the scenario links the cascade dropped', () => {
  // Old seed words 1-4 (das-brot, trinken, essen, reisen), the editor's own words 8 and 9.
  test.each([
    ['at the start', [1, 2, 3, 8, 9], ['das-brot', 'trinken', 'essen', 8, 9]],
    ['in the middle', [8, 1, 2, 3, 9], [8, 'das-brot', 'trinken', 'essen', 9]],
    ['at the end', [8, 9, 1, 2, 3], [8, 9, 'das-brot', 'trinken', 'essen']],
    ['in several runs', [1, 2, 8, 3, 4, 9], ['das-brot', 'trinken', 8, 'essen', 'reisen', 9]],
  ])('restores consecutive dropped links %s in their captured order', async (_, before, after) => {
    const fake = seededScenario(before)

    await loadReplacingSeedContent(fake.payload, cafeBundle)

    const expected = after.map((link) => (typeof link === 'number' ? link : idOf(fake, 'words', `${link}|test`)))
    expect(fake.docs('scenarios')[0].keyVocabulary).toEqual(expected)
  })

  test.each([
    ['adds a link next to them', [8, 7, 9], [8, 'das-brot', 'trinken', 7, 9]],
    ['removes the link before them', [9, 7], ['das-brot', 'trinken', 9, 7]],
  ])('keeps the links in place when an editor %s during the run', async (_, edited, after) => {
    const fake = seededScenario([8, 1, 2, 9])
    // While the words load (the old seed words already deleted), an editor
    // changes the scenario's links.
    const create = fake.spies.create.getMockImplementation()
    if (!create) throw new Error('fake create')
    fake.spies.create.mockImplementationOnce(async (args) => {
      await fake.payload.update({ collection: 'scenarios', data: { keyVocabulary: edited }, id: 21 })
      return create(args)
    })

    await loadReplacingSeedContent(fake.payload, cafeBundle)

    const expected = after.map((link) => (typeof link === 'number' ? link : idOf(fake, 'words', `${link}|test`)))
    expect(fake.docs('scenarios')[0].keyVocabulary).toEqual(expected)
  })
})
