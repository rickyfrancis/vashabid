// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { PreparedGrammarMistake } from './grammar-mistakes'
import type { PreparedGrammarTopic } from './grammar-topics'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const word = (lemma: string, wordType: PreparedWord['wordType'], rank: number): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: [],
  gender: null,
  headword: lemma,
  importKey: `${lemma}|${wordType}`,
  lemma,
  measures: noWordMeasures,
  rank,
  slug: lemma.toLowerCase(),
  usageLabels: [],
  wordType,
})
const schon = word('schon', 'adverb', 57)
const schoen = word('schön', 'adjective', 120)

const pronouns: PreparedGrammarTopic = {
  category: 'Pronouns',
  cefrLevel: 'A1',
  conversionWarnings: [],
  englishTitle: 'Personal pronouns',
  explanations: [richTextParagraphs('er, sie, es follow the noun.')],
  firstBatch: 1,
  importKey: 'personal-pronouns',
  links: [],
  name: 'Personalpronomen',
  order: 3,
  prerequisites: [],
  rule: null,
  sentenceShare: 12.5,
  slug: 'personal-pronouns',
  summary: 'er, sie, es follow the noun.',
}

const ganzSchoen: PreparedGrammarMistake = {
  category: 'Leicht zu verwechselnde Wörter',
  confusedWords: ['schon|adverb'],
  correct: null,
  correction: 'schön',
  englishMessage: 'In the set phrase ganz schön the word is schön, with the umlaut.',
  germanMessage: 'Meinten Sie „schön“?',
  importKey: '110',
  learnerRelevant: true,
  link: 'https://community.languagetool.org/rule/show/SCHON_SCHÖN?lang=de',
  relevance: 'vocabulary',
  rightWords: ['schön|adjective'],
  ruleId: 'SCHON_SCHÖN[4]',
  source: 'languagetool',
  title: 'schonen vs. schönen',
  topic: null,
  wrong: 'Das ist ganz [schon] teuer.',
}
const esForMasculine: PreparedGrammarMistake = {
  category: 'Wörter',
  confusedWords: [],
  correct: 'Ich finde den Tisch schön. Er ist neu.',
  correction: 'Er',
  englishMessage: "er, sie, es follow the noun's grammatical gender.",
  germanMessage: null,
  importKey: '1088',
  learnerRelevant: true,
  link: null,
  relevance: 'learner',
  rightWords: [],
  ruleId: 'personal-pronouns:1',
  source: 'worter',
  title: 'es for a masculine thing',
  topic: 'personal-pronouns',
  wrong: 'Ich finde den Tisch schön. [Es] ist neu.',
}

function bundleOf(mistakes: PreparedGrammarMistake[], words: PreparedWord[] = [schon, schoen]) {
  return preparedBundle({ 'grammar-mistakes': mistakes, 'grammar-topics': [pronouns], words })
}

const now = () => new Date('2026-12-11T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'grammar-topics', 'grammar-mistakes'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, collection: string, importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function mistakeCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'grammar-mistakes')
}

describe('load: grammar mistakes', () => {
  test('the first import creates each mistake published, linked to its topic and its right and confused words', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([ganzSchoen, esForMasculine]), { now })

    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({
      _status: 'published',
      category: 'Leicht zu verwechselnde Wörter',
      correct: null,
      correction: 'schön',
      edited: false,
      englishMessage: 'In the set phrase ganz schön the word is schön, with the umlaut.',
      germanMessage: 'Meinten Sie „schön“?',
      learnerRelevant: true,
      lifecycleStatus: 'active',
      link: 'https://community.languagetool.org/rule/show/SCHON_SCHÖN?lang=de',
      relevance: 'vocabulary',
      ruleId: 'SCHON_SCHÖN[4]',
      source: 'languagetool',
      title: 'schonen vs. schönen',
      topic: null,
      words: {
        confused: [stored(fake, 'words', 'schon|adverb').id],
        right: [stored(fake, 'words', 'schön|adjective').id],
      },
      wrong: 'Das ist ganz [schon] teuer.',
    })
    expect(stored(fake, 'grammar-mistakes', '1088')).toMatchObject({
      topic: stored(fake, 'grammar-topics', 'personal-pronouns').id,
      words: { confused: [], right: [] },
    })
    expect(mistakeCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2 })
  })

  test('a repeat import leaves every mistake untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([ganzSchoen, esForMasculine])
    await loadBundle(fake.payload, bundle, { now })

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(mistakeCounts(importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
  })

  test('a Wörter change to an unedited mistake updates it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ganzSchoen]), { now })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...ganzSchoen, englishMessage: 'ganz schön: pretty, quite.' }]),
      { now },
    )

    expect(mistakeCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({ englishMessage: 'ganz schön: pretty, quite.' })
  })

  test("an editor's change makes a mistake edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ganzSchoen]), { now })
    await fake.payload.update({
      collection: 'grammar-mistakes',
      data: { englishMessage: 'schon = already; schön = beautiful.' },
      id: stored(fake, 'grammar-mistakes', '110').id,
    } as never)

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...ganzSchoen, correction: 'schön!' }]), { now })

    expect(mistakeCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({
      correction: 'schön',
      englishMessage: 'schon = already; schön = beautiful.',
      openImportConflict: true,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({ collection: 'grammar-mistakes', importKey: '110', title: 'schonen vs. schönen' }),
    ])
  })

  test('a mistake Wörter no longer has is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ganzSchoen, esForMasculine]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([esForMasculine]), { now })

    expect(mistakeCounts(importRun)).toMatchObject({ archived: 1 })
    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({ lifecycleStatus: 'archived' })
  })

  test('a word the bundle does not hold is left out, and linked once a later import brings it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, { ...bundleOf([ganzSchoen], [schoen]), manifest: { ...bundleOf([]).manifest, subset: true } }, { now })
    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({ words: { confused: [] } })

    const { importRun } = await loadBundle(fake.payload, bundleOf([ganzSchoen]), { now })

    expect(mistakeCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'grammar-mistakes', '110')).toMatchObject({
      words: { confused: [stored(fake, 'words', 'schon|adverb').id] },
    })
  })
})
