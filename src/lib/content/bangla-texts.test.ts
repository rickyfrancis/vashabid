// @vitest-environment node
import type { CollectionConfig, Field } from 'payload'
import { describe, expect, test } from 'vitest'

import { Examples } from '../../../collections/Examples'
import { GrammarTopics } from '../../../collections/GrammarTopics'
import { MemoryHooks } from '../../../collections/MemoryHooks'
import { Phrases } from '../../../collections/Phrases'
import { ReadingPool } from '../../../collections/ReadingPool'
import { Scenarios } from '../../../collections/Scenarios'
import { TopicTags } from '../../../collections/TopicTags'
import { Words } from '../../../collections/Words'
import { richTextParagraphs } from '../payload/fields/rich-text'
import { banglaTexts, type BanglaCollection } from './bangla-texts'

const configs: Record<BanglaCollection, CollectionConfig> = {
  examples: Examples,
  'grammar-topics': GrammarTopics,
  'memory-hooks': MemoryHooks,
  phrases: Phrases,
  'reading-pool': ReadingPool,
  scenarios: Scenarios,
  'topic-tags': TopicTags,
  words: Words,
}

type Data = Record<string, unknown>

/** A document with a marker of its own in every Bangla field of the config, and the markers. */
function filled(config: CollectionConfig): { doc: Data; markers: string[] } {
  const markers: string[] = []
  const value = (field: Field, bangla: boolean): [string, unknown][] => {
    if (field.type === 'tabs') return field.tabs.flatMap((tab) => tab.fields.flatMap((child) => value(child, bangla)))
    if (field.type === 'row' || field.type === 'collapsible') return field.fields.flatMap((child) => value(child, bangla))
    if (!('name' in field)) return []
    const inBangla = bangla || field.name === 'bangla' || field.name === 'banglaExplanation'
    if (field.type === 'group' || field.type === 'array') {
      const entries = field.fields.flatMap((child) => value(child, inBangla))
      if (entries.length === 0) return []
      const object = Object.fromEntries(entries)
      return [[field.name, field.type === 'array' ? [object] : object]]
    }
    if (!inBangla) return []
    const marker = `বাংলা ${markers.length}`
    markers.push(marker)
    if (field.type === 'richText') return [[field.name, richTextParagraphs(marker)]]
    return [[field.name, marker]]
  }
  const doc = Object.fromEntries(config.fields.flatMap((field) => value(field, false)))
  return { doc, markers }
}

describe('the Bangla of a document', () => {
  test.each(Object.keys(configs) as BanglaCollection[])('of %s is every Bangla field of the collection', (slug) => {
    const { doc, markers } = filled(configs[slug])
    expect(markers.length).toBeGreaterThan(0)
    const { bangla } = banglaTexts(slug, doc)
    for (const marker of markers) expect(bangla).toContain(marker)
  })

  test.each(Object.keys(configs) as BanglaCollection[])('of an empty %s is nothing', (slug) => {
    expect(banglaTexts(slug, {}).bangla).toBe('')
    expect(banglaTexts(slug, { bangla: { explanation: '  ', meanings: [], translation: null } }).bangla).toBe('')
  })
})

/** One change of each German or English text the Bangla of a collection is based on. */
const sources: Record<BanglaCollection, [Data, Data[]]> = {
  examples: [
    { english: { translation: 'Bread.' }, germanSentence: 'Brot.' },
    [{ germanSentence: 'Das Brot.' }, { english: { translation: 'A bread.' } }],
  ],
  'grammar-topics': [
    {
      english: { commonMistakes: [{ mistake: 'a' }], explanations: [{ explanation: richTextParagraphs('One') }] },
      examples: [{ englishExplanation: 'e', germanSentence: 'g' }],
      name: 'Dativ',
    },
    [
      { name: 'Akkusativ' },
      { english: { commonMistakes: [{ mistake: 'a' }], explanations: [{ explanation: richTextParagraphs('Two') }] } },
      { english: { commonMistakes: [], explanations: [{ explanation: richTextParagraphs('One') }] } },
      { examples: [{ englishExplanation: 'e', germanSentence: 'other' }] },
    ],
  ],
  'memory-hooks': [
    { english: { keyword: 'k', scene: 's' }, word: 3 },
    [{ word: 4 }, { english: { keyword: 'other', scene: 's' } }, { english: { keyword: 'k', scene: 'other' } }],
  ],
  phrases: [
    {
      english: { terms: [{ term: 'sorry' }] },
      example: { englishTranslation: 'I am sorry.', germanSentence: 'Es tut mir leid.' },
      germanNote: 'n',
      phrase: 'es tut mir leid',
    },
    [
      { phrase: 'tut mir leid' },
      { english: { terms: [{ term: 'pardon' }] } },
      { germanNote: 'other' },
      { example: { englishTranslation: 'Sorry.', germanSentence: 'Es tut mir leid.' } },
      { example: { englishTranslation: 'I am sorry.', germanSentence: 'Tut mir leid.' } },
    ],
  ],
  'reading-pool': [
    { english: { translation: 'Bread.' }, germanSentence: 'Brot.' },
    [{ germanSentence: 'Das Brot.' }, { english: { translation: 'A bread.' } }],
  ],
  scenarios: [
    {
      dialogue: [{ englishExplanation: 'e', germanLine: 'g' }],
      english: { culturalNotes: [{ note: 'n' }], explanation: richTextParagraphs('One') },
      learnerGoal: 'Ziel',
      title: 'Im Café',
    },
    [
      { title: 'Im Restaurant' },
      { learnerGoal: 'Anderes Ziel' },
      { dialogue: [{ englishExplanation: 'other', germanLine: 'g' }] },
      { english: { culturalNotes: [], explanation: richTextParagraphs('One') } },
      { english: { culturalNotes: [{ note: 'n' }], explanation: richTextParagraphs('Two') } },
    ],
  ],
  'topic-tags': [
    { english: { description: 'd', name: 'Food' }, name: 'Essen' },
    [{ name: 'Trinken' }, { english: { description: 'other', name: 'Food' } }, { english: { description: 'd', name: 'Drink' } }],
  ],
  words: [
    {
      english: { commonMistakes: [{ mistake: 'm' }], explanation: 'x', meanings: [{ id: 'row1', meaning: 'bread' }] },
      headword: 'das Brot',
      rank: 5,
    },
    [
      { headword: 'das Brötchen' },
      { english: { commonMistakes: [{ mistake: 'm' }], explanation: 'x', meanings: [{ meaning: 'loaf' }] } },
      { english: { commonMistakes: [{ mistake: 'm' }], explanation: 'y', meanings: [{ meaning: 'bread' }] } },
      { english: { commonMistakes: [], explanation: 'x', meanings: [{ meaning: 'bread' }] } },
    ],
  ],
}

describe('the German and English a document’s Bangla is based on', () => {
  test.each(Object.entries(sources) as [BanglaCollection, [Data, Data[]]][])('of %s moves with each of its texts', (slug, [doc, changes]) => {
    const before = banglaTexts(slug, doc).source
    for (const change of changes) expect(banglaTexts(slug, { ...doc, ...change }).source, JSON.stringify(change)).not.toBe(before)
  })

  test('does not move with row ids, spacing, figures or Bangla', () => {
    const [doc] = sources.words
    const same = {
      ...doc,
      bangla: { meanings: [{ meaning: 'রুটি' }] },
      english: { commonMistakes: [{ id: 'other', mistake: 'm ' }], explanation: 'x', meanings: [{ id: 'row2', meaning: ' bread' }, { meaning: '' }] },
      rank: 9,
    }
    expect(banglaTexts('words', same).source).toBe(banglaTexts('words', doc).source)
  })
})
