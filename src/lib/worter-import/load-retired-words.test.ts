// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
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
  slug: `${lemma}-${wordType}`,
  usageLabels: [],
  wordType,
})

const sein = word('sein', 'verb', 2)
const erfahrenAdjective = word('erfahren', 'adjective', 500)
const erfahrenVerb = word('erfahren', 'verb', 501)

const bundleOf = (words: PreparedWord[]): PreparedBundle => preparedBundle({ words })

const LEARNER = 7
const OTHER_LEARNER = 8

function fakeWithWords() {
  return createFakePayload({}, { versioned: ['words'] })
}

function idOf(fake: ReturnType<typeof fakeWithWords>, importKey: string): number {
  const stored = fake.docs('words').find((doc) => doc.importKey === importKey)
  if (!stored) throw new Error(`No stored word ${importKey}`)
  return stored.id
}

/** A learner's vocabulary entry, as the learning engine writes it. */
async function addToVocabulary(fake: ReturnType<typeof fakeWithWords>, learner: number, wordId: number) {
  await fake.payload.create({
    collection: 'vocabulary',
    data: {
      addedAt: '2026-12-01T09:00:00.000Z',
      addedHow: 'added-from-page',
      known: false,
      learner,
      retired: false,
      word: wordId,
    },
  })
}

const retiredOf = (fake: ReturnType<typeof fakeWithWords>, learner: number) =>
  fake
    .docs('vocabulary')
    .filter((entry) => entry.learner === learner)
    .map((entry) => ({ retired: entry.retired, word: entry.word }))

describe('load: retired words (#41)', () => {
  test('archiving a word marks it retired for the learners who have it, and for no one else', async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective, erfahrenVerb]))
    const adjective = idOf(fake, 'erfahren|adjective')
    const seinID = idOf(fake, 'sein|verb')
    await addToVocabulary(fake, LEARNER, adjective)
    await addToVocabulary(fake, LEARNER, seinID)
    await addToVocabulary(fake, OTHER_LEARNER, seinID)

    await loadBundle(fake.payload, bundleOf([sein, erfahrenVerb]))

    expect(retiredOf(fake, LEARNER)).toEqual([
      { retired: true, word: adjective },
      { retired: false, word: seinID },
    ])
    expect(retiredOf(fake, OTHER_LEARNER)).toEqual([{ retired: false, word: seinID }])
  })

  test('a re-import that archives nothing writes no vocabulary entry', async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    await addToVocabulary(fake, LEARNER, idOf(fake, 'erfahren|adjective'))
    await loadBundle(fake.payload, bundleOf([sein]))
    fake.spies.update.mockClear()

    await loadBundle(fake.payload, bundleOf([sein]))

    const vocabularyWrites = fake.spies.update.mock.calls.filter(([call]) => call.collection === 'vocabulary')
    expect(vocabularyWrites).toEqual([])
    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: true, word: idOf(fake, 'erfahren|adjective') }])
  })

  test('a retired word that comes back in a later import is no longer retired', async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    const adjective = idOf(fake, 'erfahren|adjective')
    await addToVocabulary(fake, LEARNER, adjective)
    await loadBundle(fake.payload, bundleOf([sein]))

    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))

    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: false, word: adjective }])
  })

  test('a word an admin archived is not retired', async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    const adjective = idOf(fake, 'erfahren|adjective')
    await addToVocabulary(fake, LEARNER, adjective)
    await fake.payload.update({ collection: 'words', data: { lifecycleStatus: 'archived' }, id: adjective })

    await loadBundle(fake.payload, bundleOf([sein]))

    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: false, word: adjective }])
  })
})

/** An editor's unpublished change to a word: a draft over the published word. */
async function editDraft(fake: ReturnType<typeof fakeWithWords>, wordId: number) {
  await fake.payload.update({ collection: 'words', data: { headword: 'erfahren (edited)' }, draft: true, id: wordId })
}

/**
 * An editor publishes the word's latest version, and Payload runs the Words
 * collection's afterChange hooks on the result (the fake runs no hooks).
 */
async function publish(fake: ReturnType<typeof fakeWithWords>, wordId: number) {
  const previousDoc = (
    await fake.payload.find({ collection: 'words', depth: 0, draft: true, where: { id: { equals: wordId } } })
  ).docs[0]
  const doc = await fake.payload.update({ collection: 'words', data: { _status: 'published' }, id: wordId })
  let result = doc
  for (const hook of Words.hooks?.afterChange ?? []) {
    result = await hook({
      collection: Words as never,
      context: {},
      data: { _status: 'published' },
      doc: result,
      operation: 'update',
      previousDoc,
      req: { context: {}, payload: fake.payload } as never,
    })
  }
}

describe('import-archived drafts (#41, fix round 2)', () => {
  test("a dropped word with an editor's draft retires no one until the draft is published", async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    const adjective = idOf(fake, 'erfahren|adjective')
    await addToVocabulary(fake, LEARNER, adjective)
    await editDraft(fake, adjective)

    // The import archives the draft only: the published word is still live.
    await loadBundle(fake.payload, bundleOf([sein]))
    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: false, word: adjective }])

    await publish(fake, adjective)

    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: true, word: adjective }])
  })

  test("a retired word restored on an editor's draft is retired until the draft is published", async () => {
    const fake = fakeWithWords()
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    const adjective = idOf(fake, 'erfahren|adjective')
    await addToVocabulary(fake, LEARNER, adjective)
    await loadBundle(fake.payload, bundleOf([sein]))
    await editDraft(fake, adjective)

    // The word is back in Wörter; the import restores it on the draft.
    await loadBundle(fake.payload, bundleOf([sein, erfahrenAdjective]))
    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: true, word: adjective }])

    await publish(fake, adjective)

    expect(retiredOf(fake, LEARNER)).toEqual([{ retired: false, word: adjective }])
  })
})
