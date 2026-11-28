// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { grammarTopicLinkSeeds } from './data/grammarTopics'
import { seedGrammarTopicLinks } from './seedGrammarTopicLinks'
import { createFakePayload, type StoredDoc } from './test-support/fake-payload'

function seededFixture(topics: StoredDoc[] = []) {
  return createFakePayload({
    'grammar-topics': topics,
    'topic-tags': [
      { id: 1, slug: 'grammatik' },
      { id: 2, slug: 'arbeit-und-studium' },
      { id: 3, slug: 'essen-und-trinken' },
    ],
    words: [
      { id: 41, importKey: 'machen|verb', slug: 'machen' },
      { id: 42, importKey: 'arbeiten|verb', slug: 'arbeiten' },
    ],
  })
}

const separableVerbs: StoredDoc = { id: 18, importKey: 'separable-verbs', slug: 'separable-verbs' }
const relativeClauses: StoredDoc = { id: 63, importKey: 'relative-clauses', slug: 'relative-clauses' }

describe('seeding the grammar topic links', () => {
  test("carries the old seed topics' words and topic tags over to the Wörter topics on the same subject", () => {
    expect(grammarTopicLinkSeeds.map((seed) => seed.topic)).toEqual([
      'articles',
      'accusative',
      'personal-pronouns',
      'present-regular',
      'modal-verbs',
      'perfekt-haben',
      'perfekt-sein',
      'separable-verbs',
      'relative-clauses',
    ])
  })

  test('links each imported topic to its seed words and topic tags, keeping only words that exist', async () => {
    const fake = seededFixture([separableVerbs, relativeClauses])

    const summary = await seedGrammarTopicLinks(fake.payload)

    expect(fake.docs('grammar-topics').find((doc) => doc.id === 18)).toMatchObject({
      relatedWords: [42, 41],
      topicTags: [1, 2],
    })
    expect(fake.spies.update).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'grammar-topics', draft: false, id: 18, overrideAccess: true }),
    )
    expect(summary.droppedWordLinks).toEqual([
      { seed: 'relative-clauses', word: 'der-termin' },
      { seed: 'relative-clauses', word: 'der-bahnhof' },
    ])
  })

  test('skips the topics the fixture does not have and writes nothing the second time', async () => {
    const fake = seededFixture([separableVerbs])
    await seedGrammarTopicLinks(fake.payload)
    fake.spies.update.mockClear()

    const summary = await seedGrammarTopicLinks(fake.payload)

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ created: 0, unchanged: 1, updated: 0 })
  })

  test('fails loudly when a topic tag is missing', async () => {
    const fake = createFakePayload({ 'grammar-topics': [separableVerbs], 'topic-tags': [], words: [] })

    await expect(seedGrammarTopicLinks(fake.payload)).rejects.toThrow(/grammatik/)
  })
})
