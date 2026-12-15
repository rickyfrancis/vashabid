// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { loadBundle } from './load'
import { prepareBundle } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import {
  insertGrammar,
  type WorterGrammarTopicRow,
} from './test-support/worter-grammar'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const nounGender: WorterGrammarTopicRow = {
  category: 'Nouns and articles',
  cefr: 'A1',
  first_batch: 3,
  id: 'noun-gender',
  links: JSON.stringify([
    {
      source: 'boise',
      title: 'Die Substantive – Nouns',
      url: 'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/nouns/',
    },
  ]),
  requires: '[]',
  rule: 'gender_rule_noun',
  sort: 1,
  summary: 'Every German noun is masculine (der), feminine (die) or neuter (das).',
  tatoeba_share: 2.59,
  title: 'Noun gender: der, die, das',
  title_de: 'Genus der Substantive',
}
const articles: WorterGrammarTopicRow = {
  category: 'Nouns and articles',
  cefr: 'A1',
  first_batch: 2,
  id: 'articles',
  requires: '["noun-gender"]',
  rule: 'articles',
  sort: 2,
  summary: 'der, die, das are definite; ein, eine indefinite.',
  tatoeba_share: 4.39,
  title: 'Definite and indefinite articles',
  title_de: 'Bestimmter und unbestimmter Artikel',
}
const accusative: WorterGrammarTopicRow = {
  category: 'Cases',
  cefr: 'A1',
  first_batch: 1,
  id: 'accusative',
  requires: '["articles", "noun-gender"]',
  rule: 'accusative_object',
  sort: 14,
  summary: 'The accusative marks the direct object.',
  tatoeba_share: 47.78,
  title: 'The accusative case',
  title_de: 'Der Akkusativ',
}

function grammarDatabase(
  topics: readonly WorterGrammarTopicRow[],
  explanations: Parameters<typeof insertGrammar>[2] = [],
): string {
  const databasePath = createWorterDatabase([])
  insertGrammar(databasePath, topics, explanations)
  return databasePath
}

describe('prepare: grammar topics', () => {
  test("turns each Wörter topic into a grammar topic keyed by Wörter's topic id, in learning order", () => {
    const databasePath = grammarDatabase([accusative, articles, nounGender])

    const topics = prepareBundle({ databasePath, source }).collections['grammar-topics']

    expect(
      topics.map((topic) => Object.fromEntries(Object.entries(topic).filter(([key]) => key !== 'explanations'))),
    ).toEqual([
      {
        category: 'Nouns and articles',
        cefrLevel: 'A1',
        conversionWarnings: [],
        englishTitle: 'Noun gender: der, die, das',
        explanationCredits: [],
        firstBatch: 3,
        importKey: 'noun-gender',
        links: [
          {
            title: 'Die Substantive – Nouns',
            url: 'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/nouns/',
          },
        ],
        name: 'Genus der Substantive',
        order: 1,
        prerequisites: [],
        rule: 'gender_rule_noun',
        sentenceShare: 2.59,
        slug: 'noun-gender',
        summary: 'Every German noun is masculine (der), feminine (die) or neuter (das).',
      },
      {
        category: 'Nouns and articles',
        cefrLevel: 'A1',
        conversionWarnings: [],
        englishTitle: 'Definite and indefinite articles',
        explanationCredits: [],
        firstBatch: 2,
        importKey: 'articles',
        links: [],
        name: 'Bestimmter und unbestimmter Artikel',
        order: 2,
        prerequisites: ['noun-gender'],
        rule: 'articles',
        sentenceShare: 4.39,
        slug: 'articles',
        summary: 'der, die, das are definite; ein, eine indefinite.',
      },
      {
        category: 'Cases',
        cefrLevel: 'A1',
        conversionWarnings: [],
        englishTitle: 'The accusative case',
        explanationCredits: [],
        firstBatch: 1,
        importKey: 'accusative',
        links: [],
        name: 'Der Akkusativ',
        order: 14,
        prerequisites: ['articles', 'noun-gender'],
        rule: 'accusative_object',
        sentenceShare: 47.78,
        slug: 'accusative',
        summary: 'The accusative marks the direct object.',
      },
    ])
  })
})

/** A rich-text value as an outline: node types (heading tags) and their text. */
function outline(node: { children?: unknown[]; tag?: string; text?: string; type: string }): unknown {
  if (node.type === 'text') return node.text
  const children = (node.children ?? []) as Parameters<typeof outline>[0][]
  return { [node.tag ? `${node.type}:${node.tag}` : node.type]: children.map(outline) }
}

const accusativeMarkdown = `The accusative marks the **direct object**:

| Ich sehe **den Mann**. | I see **the man**. |
| --- | --- |
| Er liest das Buch. | He reads the book. |

### Accusative prepositions

- durch
- für`

describe('prepare: grammar explanations', () => {
  test("converts Wörter's explanations from Markdown to rich text with tables, in their order", () => {
    const databasePath = grammarDatabase(
      [accusative, articles, nounGender],
      [
        { sort: 1, text_md: 'Ask **wen oder was?** to find it.', topic_id: 'accusative' },
        { sort: 0, text_md: accusativeMarkdown, topic_id: 'accusative' },
      ],
    )

    const topic = prepareBundle({ databasePath, source }).collections['grammar-topics'].find(
      (candidate) => candidate.importKey === 'accusative',
    )

    expect(topic?.explanations.map((explanation) => explanation.root.children.map(outline))).toEqual([
      [
        { paragraph: ['The accusative marks the ', 'direct object', ':'] },
        {
          table: [
            {
              tablerow: [
                { tablecell: [{ paragraph: [' Ich sehe ', 'den Mann', '. '] }] },
                { tablecell: [{ paragraph: [' I see ', 'the man', '. '] }] },
              ],
            },
            {
              tablerow: [
                { tablecell: [{ paragraph: [' Er liest das Buch. '] }] },
                { tablecell: [{ paragraph: [' He reads the book. '] }] },
              ],
            },
          ],
        },
        { 'heading:h3': ['Accusative prepositions'] },
        { 'list:ul': [{ listitem: ['durch'] }, { listitem: ['für'] }] },
      ],
      [{ paragraph: ['Ask ', 'wen oder was?', ' to find it.'] }],
    ])
    expect(topic?.conversionWarnings).toEqual([])
  })

  test('each explanation from an outside source keeps its title, link and license; one of its own none', () => {
    const explanation = { sort: 0, text_md: 'Learn each noun with its article.', topic_id: 'noun-gender' }
    const databasePath = grammarDatabase(
      [{ ...nounGender, links: '[]' }],
      [
        {
          ...explanation,
          license: 'CC BY 4.0',
          source: 'boise',
          title: 'Genus der Substantive – Nouns and grammatical gender',
          url: 'https://boisestate.pressbooks.pub/chapter/nouns-and-grammatical-gender/',
        },
        {
          ...explanation,
          license: 'Own text, written for this database',
          sort: 1,
          source: 'worter',
          title: 'A tip',
          url: null,
        },
        { ...explanation, sort: 2, title: 'Elsewhere', url: 'javascript:alert(1)' },
      ],
    )

    const [topic] = prepareBundle({ databasePath, source }).collections['grammar-topics']

    expect(topic.explanations).toHaveLength(3)
    expect(topic.explanationCredits).toEqual([
      {
        sourceLicense: 'CC BY 4.0',
        sourceTitle: 'Genus der Substantive – Nouns and grammatical gender',
        sourceUrl: 'https://boisestate.pressbooks.pub/chapter/nouns-and-grammatical-gender/',
      },
      null,
      { sourceLicense: 'CC BY 4.0', sourceTitle: 'Elsewhere', sourceUrl: null },
    ])
    // Wörter's name for the source names nothing a reader knows.
    expect(JSON.stringify(topic)).not.toContain('"boise"')
  })
})

describe('prepare: explanations that do not convert cleanly', () => {
  test('lists a table that comes out with other rows or tables than the Markdown has, and keeps the explanation', () => {
    const raggedTable = `Endings:

| | masculine | feminine |
| --- | --- | --- |
| nominative | der | die |
| accusative | den | die | die |`
    const databasePath = grammarDatabase(
      [accusative, articles, nounGender],
      [
        { sort: 0, text_md: 'All fine here.', topic_id: 'accusative' },
        { sort: 1, text_md: raggedTable, topic_id: 'accusative' },
      ],
    )

    const topic = prepareBundle({ databasePath, source }).collections['grammar-topics'].find(
      (candidate) => candidate.importKey === 'accusative',
    )

    expect(topic?.conversionWarnings).toEqual([
      'Explanation 2: the Markdown has 1 table (3 rows), the rich text 2 tables (2, 1 rows)',
    ])
    expect(topic?.explanations).toHaveLength(2)
  })

  test('does not list a table whose empty header row is left out, as nothing is lost', () => {
    const numbers = `| | | |
| --- | --- | --- |
| 0 null | 1 eins | 2 zwei |
| 3 drei | 4 vier | 5 fünf |`
    const databasePath = grammarDatabase([nounGender], [{ sort: 0, text_md: numbers, topic_id: 'noun-gender' }])

    const [topic] = prepareBundle({ databasePath, source }).collections['grammar-topics']

    expect(topic.conversionWarnings).toEqual([])
    expect(topic.explanations[0].root.children.map(outline)).toEqual([
      {
        table: [
          {
            tablerow: [
              { tablecell: [{ paragraph: [' 0 null '] }] },
              { tablecell: [{ paragraph: [' 1 eins '] }] },
              { tablecell: [{ paragraph: [' 2 zwei '] }] },
            ],
          },
          {
            tablerow: [
              { tablecell: [{ paragraph: [' 3 drei '] }] },
              { tablecell: [{ paragraph: [' 4 vier '] }] },
              { tablecell: [{ paragraph: [' 5 fünf '] }] },
            ],
          },
        ],
      },
    ])
  })

  test('lists Markdown left in the text as it is, such as emphasis that never closes', () => {
    const databasePath = grammarDatabase(
      [nounGender],
      [
        {
          sort: 0,
          text_md: 'Same meaning as the simple past: **Wolfgang **hat heute Frühstück gemacht.',
          topic_id: 'noun-gender',
        },
      ],
    )

    const [topic] = prepareBundle({ databasePath, source }).collections['grammar-topics']

    expect(topic.conversionWarnings).toEqual([
      'Explanation 1: Markdown left as text: "…simple past: **Wolfgang **hat heute Frühstüc…"',
    ])
  })
})

describe('prepare: prerequisites', () => {
  test('puts every topic after the topics it builds on, whatever their learning order', () => {
    const databasePath = grammarDatabase([
      { ...nounGender, requires: '["articles"]', sort: 1 },
      { ...articles, requires: '[]', sort: 2 },
      { ...accusative, requires: '["noun-gender"]', sort: 3 },
    ])

    const topics = prepareBundle({ databasePath, source }).collections['grammar-topics']

    expect(topics.map((topic) => [topic.importKey, topic.order])).toEqual([
      ['articles', 2],
      ['noun-gender', 1],
      ['accusative', 3],
    ])
  })

  test('stops on a prerequisite Wörter has no topic for', () => {
    const databasePath = grammarDatabase([{ ...articles, requires: '["noun-gender"]' }])

    expect(() => prepareBundle({ databasePath, source })).toThrow(
      /articles.*noun-gender|noun-gender.*articles/,
    )
  })

  test('stops on topics that need each other', () => {
    const databasePath = grammarDatabase([
      { ...nounGender, requires: '["articles"]' },
      { ...articles, requires: '["noun-gender"]' },
    ])

    expect(() => prepareBundle({ databasePath, source })).toThrow(/cycle/)
  })
})

describe('prepare: grammar topics for the seed fixture', () => {
  const b1: WorterGrammarTopicRow = {
    ...accusative,
    cefr: 'B1',
    id: 'relative-clauses',
    requires: '["accusative"]',
    sort: 63,
    title: 'Relative clauses',
  }
  const b2: WorterGrammarTopicRow = { ...b1, cefr: 'B2', id: 'konjunktiv-i', requires: '[]', sort: 75 }

  test('keeps the topics of the chosen levels and the extra topics, with every prerequisite they need', () => {
    const databasePath = grammarDatabase([
      nounGender,
      articles,
      { ...accusative, cefr: 'A2' },
      b1,
      b2,
    ])

    const bundle = prepareBundle({
      databasePath,
      grammarSubset: { cefrLevels: ['A1'], extraTopics: ['relative-clauses'] },
      source,
    })

    expect(bundle.collections['grammar-topics'].map((topic) => topic.importKey)).toEqual([
      'noun-gender',
      'articles',
      'accusative',
      'relative-clauses',
    ])
    expect(bundle.manifest.counts['grammar-topics']).toBe(4)
  })

  test('stops when a named extra topic is not in the Wörter database', () => {
    const databasePath = grammarDatabase([nounGender])

    expect(() =>
      prepareBundle({ databasePath, grammarSubset: { cefrLevels: ['A1'], extraTopics: ['passive'] }, source }),
    ).toThrow(/passive/)
  })

  test('a grammar-only extract is a subset of Wörter: loaded over a full import, it archives no topic it leaves out', async () => {
    const databasePath = grammarDatabase([nounGender, articles, { ...accusative, cefr: 'A2' }, b1])
    const fake = createFakePayload({}, { versioned: ['grammar-topics'] })
    await loadBundle(fake.payload, prepareBundle({ databasePath, source }))

    const extract = prepareBundle({
      databasePath,
      grammarSubset: { cefrLevels: ['A1'], extraTopics: [] },
      source,
    })
    const { importRun } = await loadBundle(fake.payload, extract)

    expect(extract.manifest.subset).toBe(true)
    expect(importRun.archived).toEqual([])
    expect(
      fake.docs('grammar-topics').map((topic) => [topic.importKey, topic.lifecycleStatus]),
    ).toEqual([
      ['noun-gender', 'active'],
      ['articles', 'active'],
      ['accusative', 'active'],
      ['relative-clauses', 'active'],
    ])
  })
})
