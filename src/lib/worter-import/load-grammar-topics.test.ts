// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle } from './bundle'
import type { PreparedGrammarTopic } from './grammar-topics'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

/** What an explanation without a credit (#97) stores. */
const noCredit = { sourceLicense: null, sourceTitle: null, sourceUrl: null }

const nounGender: PreparedGrammarTopic = {
  category: 'Nouns and articles',
  cefrLevel: 'A1',
  conversionWarnings: [],
  englishTitle: 'Noun gender: der, die, das',
  explanations: [richTextParagraphs('Learn each noun with its article.')],
  firstBatch: 3,
  importKey: 'noun-gender',
  links: [{ title: 'Die Substantive – Nouns', url: 'https://example.org/nouns' }],
  name: 'Genus der Substantive',
  order: 1,
  prerequisites: [],
  rule: 'gender_rule_noun',
  sentenceShare: 2.59,
  slug: 'noun-gender',
  summary: 'Every German noun is masculine, feminine or neuter.',
}
const articles: PreparedGrammarTopic = {
  ...nounGender,
  englishTitle: 'Definite and indefinite articles',
  explanations: [
    richTextParagraphs('der, die, das are definite.'),
    richTextParagraphs('ein and eine are indefinite.'),
  ],
  firstBatch: 2,
  importKey: 'articles',
  links: [],
  name: 'Bestimmter und unbestimmter Artikel',
  order: 2,
  prerequisites: ['noun-gender'],
  rule: 'articles',
  sentenceShare: 4.39,
  slug: 'articles',
  summary: 'Articles come before the noun.',
}
const accusative: PreparedGrammarTopic = {
  ...nounGender,
  category: 'Cases',
  conversionWarnings: ['Explanation 1: Markdown left as text: "**Mein Hund schläft **den…"'],
  englishTitle: 'The accusative case',
  importKey: 'accusative',
  name: 'Der Akkusativ',
  order: 14,
  prerequisites: ['articles', 'noun-gender'],
  rule: 'accusative_object',
  sentenceShare: 47.78,
  slug: 'accusative',
  summary: 'The accusative marks the direct object.',
}

function bundleOf(topics: PreparedGrammarTopic[]): PreparedBundle {
  return preparedBundle({ 'grammar-topics': topics })
}

/** A clock that moves 250 ms per reading. */
function steppingClock(start = Date.parse('2026-11-28T10:00:00.000Z')) {
  let readings = 0
  return () => new Date(start + 250 * readings++)
}

/** A fake whose grammar topics keep version rows and drafts, like Payload's. */
function versionedFake() {
  return createFakePayload({}, { versioned: ['grammar-topics'] })
}

function storedTopic(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const topic = fake.docs('grammar-topics').find((doc) => doc.importKey === importKey)
  if (!topic) throw new Error(`No stored grammar topic ${importKey}`)
  return topic
}

function grammarCounts(run: { counts?: null | { collection: string }[] }) {
  return run.counts?.find((count) => count.collection === 'grammar-topics')
}

describe('load: first import of grammar topics', () => {
  test('creates each topic published, as reviewed, with its fields and its prerequisites linked', async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), {
      now: steppingClock(),
    })

    const ids = Object.fromEntries(
      fake.docs('grammar-topics').map((doc) => [doc.importKey as string, doc.id]),
    )
    expect(storedTopic(fake, 'accusative')).toMatchObject({
      _status: 'published',
      archivedByImport: false,
      category: 'Cases',
      cefrLevel: 'A1',
      edited: false,
      english: { explanations: [{ explanation: richTextParagraphs('Learn each noun with its article.') }] },
      englishTitle: 'The accusative case',
      firstBatch: 3,
      generateSlug: false,
      importKey: 'accusative',
      lifecycleStatus: 'active',
      links: [{ title: 'Die Substantive – Nouns', url: 'https://example.org/nouns' }],
      name: 'Der Akkusativ',
      openImportConflict: false,
      order: 14,
      prerequisites: [ids.articles, ids['noun-gender']],
      review: { banglaReviewed: false, englishReviewed: true, germanReviewed: true },
      rule: 'accusative_object',
      sentenceShare: 47.78,
      slug: 'accusative',
      summary: 'The accusative marks the direct object.',
    })
    expect(storedTopic(fake, 'articles').english).toEqual({
      explanations: [
        { explanation: richTextParagraphs('der, die, das are definite.'), ...noCredit },
        { explanation: richTextParagraphs('ein and eine are indefinite.'), ...noCredit },
      ],
    })
    expect(storedTopic(fake, 'accusative').importFingerprint).toMatch(/^[0-9a-f]{64}$/)
    // One write per topic: no history rows on the first import.
    expect(fake.versions('grammar-topics')).toHaveLength(3)
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('the import run counts the topics and lists the explanations that did not convert cleanly', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), {
      now: steppingClock(),
    })

    expect(grammarCounts(importRun)).toEqual(
      expect.objectContaining({ created: 3, inBundle: 3, loaded: 3, untouched: 0 }),
    )
    expect(importRun.warnings).toEqual([
      {
        document: { relationTo: 'grammar-topics', value: storedTopic(fake, 'accusative').id },
        kind: 'explanation',
        message: 'Explanation 1: Markdown left as text: "**Mein Hund schläft **den…"',
        title: 'The accusative case',
      },
    ])
  })
})

describe('load: re-import of grammar topics', () => {
  test('a second load of the same bundle leaves every topic untouched, prerequisites included', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), { now: steppingClock() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), {
      now: steppingClock(),
    })

    expect(grammarCounts(importRun)).toEqual(
      expect.objectContaining({ created: 0, untouched: 3, updated: 0 }),
    )
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('an unedited topic Wörter changed is updated (prerequisites too); Bangla and the slug stay', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), { now: steppingClock() })
    const before = storedTopic(fake, 'accusative')
    await fake.payload.update({
      collection: 'grammar-topics',
      data: { bangla: { explanation: richTextParagraphs('কর্ম কারক') } },
      id: before.id,
    })

    const changed: PreparedGrammarTopic = {
      ...accusative,
      explanations: [richTextParagraphs('The accusative marks the direct object.')],
      prerequisites: ['articles'],
      sentenceShare: 48.1,
      slug: 'accusative-changed',
    }
    const { importRun } = await loadBundle(fake.payload, bundleOf([nounGender, articles, changed]), {
      now: steppingClock(),
    })

    expect(storedTopic(fake, 'accusative')).toMatchObject({
      bangla: { explanation: richTextParagraphs('কর্ম কারক') },
      edited: false,
      english: { explanations: [{ explanation: richTextParagraphs('The accusative marks the direct object.') }] },
      prerequisites: [storedTopic(fake, 'articles').id],
      sentenceShare: 48.1,
      slug: 'accusative',
    })
    expect(grammarCounts(importRun)).toEqual(expect.objectContaining({ untouched: 2, updated: 1 }))
  })

  test("an edited topic Wörter changed is left as it is and reported as an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), { now: steppingClock() })
    const topic = storedTopic(fake, 'accusative')
    const editorsExplanation = { explanations: [{ explanation: richTextParagraphs('An editor wrote this.') }] }
    await fake.payload.update({ collection: 'grammar-topics', data: { english: editorsExplanation }, id: topic.id })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([nounGender, articles, { ...accusative, summary: 'Wörter says it better now.' }]),
      { now: steppingClock() },
    )

    expect(storedTopic(fake, 'accusative')).toMatchObject({
      english: editorsExplanation,
      openImportConflict: true,
      summary: 'The accusative marks the direct object.',
    })
    expect(grammarCounts(importRun)).toEqual(expect.objectContaining({ conflicts: 1, untouched: 2 }))
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        collection: 'grammar-topics',
        importKey: 'accusative',
        incomingValues: expect.objectContaining({ summary: 'Wörter says it better now.' }),
        status: 'open',
        title: 'The accusative case',
      }),
    ])
  })

  test('a topic missing from the new Wörter version is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), { now: steppingClock() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([nounGender, articles]), {
      now: steppingClock(),
    })

    expect(storedTopic(fake, 'accusative')).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
    expect(importRun.archived).toEqual([
      expect.objectContaining({ collection: 'grammar-topics', importKey: 'accusative', title: 'The accusative case' }),
    ])
  })

  test('a subset of Wörter (the seed fixture) archives no topic it leaves out', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nounGender, articles, accusative]), { now: steppingClock() })
    fake.spies.update.mockClear()
    const subset = bundleOf([nounGender, articles])
    subset.manifest.subset = true

    const { importRun } = await loadBundle(fake.payload, subset, { now: steppingClock() })

    expect(storedTopic(fake, 'accusative')).toMatchObject({ archivedByImport: false, lifecycleStatus: 'active' })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(importRun.archived).toEqual([])
  })
})
