// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { readBundle } from '../../worter-import/bundle-files'
import { loadBundle } from '../../worter-import/load'
import type { PreparedWord } from '../../worter-import/bundle'
import { seedFixtureDirectory, seedFixtureWords } from './seedFixtureWords'
import { createFakePayload } from './test-support/fake-payload'

// Each test loads the whole checked-in fixture (words, grammar topics, examples) through the load, some twice.
describe('seeding the words from the seed fixture', { timeout: 20_000 }, () => {
  test("loads batch 1's words and das Okay from the checked-in fixture through the Wörter import's load", async () => {
    const fake = createFakePayload()

    const summary = await seedFixtureWords(fake.payload)

    const words = fake.docs('words')
    expect(words).toHaveLength(111)
    expect(words.filter((word) => word.batch === 1)).toHaveLength(100)
    // A word without English terms, like 379 Wörter words.
    expect(words.find((word) => word.slug === 'das-okay')).toMatchObject({
      _status: 'published',
      batch: 6,
      english: { meanings: [] },
      rank: 529,
    })
    expect(words.find((word) => word.slug === 'machen')).toMatchObject({
      _status: 'published',
      headword: 'machen',
      importKey: 'machen|verb',
      rank: 41,
    })
    // The nouns #20 shows, and every gender rule.
    expect(words.find((word) => word.slug === 'die-frau')).toMatchObject({
      noun: { cases: expect.arrayContaining([{ form: 'den Frauen', grammaticalCase: 'dative', number: 'plural' }]) },
      pluralForm: 'Frauen',
    })
    const chen = fake.docs('gender-rules').find((rule) => rule.importKey === '-chen')
    expect(words.find((word) => word.slug === 'das-maedchen')).toMatchObject({
      noun: { genderException: false, genderRule: chen?.id },
    })
    expect(words.find((word) => word.slug === 'der-moment')).toMatchObject({
      noun: { genderException: true },
    })
    // The verbs #21 shows: gehen (batch 1) and sich freuen (rank 387).
    expect(words.find((word) => word.slug === 'gehen')).toMatchObject({
      verb: {
        auxiliaries: ['sein'],
        conjugation: expect.arrayContaining([
          { form: 'ist gegangen', person: 'third-singular', tense: 'perfect' },
        ]),
        partizip2: 'gegangen',
        praeteritum: 'ging',
      },
    })
    expect(words.find((word) => word.slug === 'freuen')).toMatchObject({
      batch: 4,
      verb: { reflexive: 'accusative', reflexiveUse: 'often' },
    })
    // The word search finds (#29): gehen by ging, die Frau by Frauen, gut by
    // besser, and anfangen (rank 295) by fängt an, through each word's index.
    const formKeys = (slug: string) =>
      ((words.find((word) => word.slug === slug)?.searchIndex as { forms: { key: string }[] }).forms ?? []).map(
        (row) => row.key,
      )
    expect(words.find((word) => word.slug === 'anfangen')).toMatchObject({
      batch: 3,
      verb: { separablePrefix: 'an' },
    })
    expect(formKeys('anfangen')).toEqual(expect.arrayContaining(['fangt an', 'anzufangen']))
    expect(formKeys('gehen')).toContain('ging')
    expect(formKeys('die-frau')).toContain('frauen')
    expect(formKeys('gut')).toContain('besser')
    expect(fake.docs('gender-rules')).toHaveLength(30)
    // Wörter's 27 topics as topic tags (#25); die Angst (rank 232) with its fixed preposition.
    expect(fake.docs('topic-tags')).toHaveLength(27)
    expect(words.find((word) => word.slug === 'die-angst')).toMatchObject({
      batch: 3,
      topicTags: [fake.docs('topic-tags').find((tag) => tag.importKey === 'feelings')?.id],
    })
    expect(fake.docs('import-runs')).toEqual([
      expect.objectContaining({
        worterVersion: readBundle(seedFixtureDirectory).manifest.worterVersion,
      }),
    ])
    expect(summary).toMatchObject({
      created: 111,
      grammarTopics: { created: 32, untouched: 0 },
      removedSeedWords: [],
      untouched: 0,
    })
  })

  test("loads the fixture's phrases: those whose words it all holds, and leid's main phrase with its words linked", async () => {
    const fake = createFakePayload()

    await seedFixtureWords(fake.payload)

    const phrases = fake.docs('phrases')
    // die Angst (#25) completes one more: jemandem Angst einjagen.
    expect(phrases).toHaveLength(865)
    const idOf = (slug: string) => fake.docs('words').find((word) => word.slug === slug)?.id
    expect(phrases.find((phrase) => phrase.importKey === 'es tut mir leid')).toMatchObject({
      _status: 'published',
      slug: 'es-tut-mir-leid',
      // leidtun is not in the fixture.
      words: [
        { headword: false, word: idOf('es') },
        { headword: false, word: idOf('mir') },
        { headword: false, word: idOf('leid') },
      ],
    })
    expect(fake.docs('words').find((word) => word.slug === 'leid')).toMatchObject({
      mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid' },
    })
  })

  test("loads the fixture's grammar topics, A1 and relative clauses with their prerequisites, in learning order", async () => {
    const fake = createFakePayload()

    const summary = await seedFixtureWords(fake.payload)

    const topics = fake.docs('grammar-topics')
    expect(topics).toHaveLength(32)
    expect(topics.filter((topic) => topic.cefrLevel === 'A1')).toHaveLength(29)
    const relativeClauses = topics.find((topic) => topic.slug === 'relative-clauses')
    const ids = (keys: string[]) =>
      keys.map((key) => topics.find((topic) => topic.importKey === key)?.id)
    expect(relativeClauses).toMatchObject({
      _status: 'published',
      cefrLevel: 'B1',
      englishTitle: 'Relative clauses',
      name: 'Relativsätze',
      prerequisites: ids(['subordinate-clauses', 'genitive']),
    })
    // The explanations that did not convert cleanly are listed, not dropped.
    expect(summary.warnings).toContain(
      'The accusative case: Explanation 1: Markdown left as text: "**Mein Hund schläft **den ganze…"',
    )
  })

  test("loads the exercises of the fixture's grammar topics, every type and both gradings, linked to their topics", async () => {
    const fake = createFakePayload()

    const summary = await seedFixtureWords(fake.payload)

    const exercises = fake.docs('grammar-exercises')
    expect(summary.grammarExercises).toEqual({ created: exercises.length, untouched: 0 })
    expect(exercises.length).toBeGreaterThan(800)
    expect(new Set(exercises.map((exercise) => `${exercise.exerciseType} ${exercise.grading}`))).toEqual(
      new Set(['fill-in exact', 'fill-in model-answer', 'multiple-choice exact', 'drag-text exact', 'mark-words exact']),
    )
    const topicIDs = new Set(fake.docs('grammar-topics').map((topic) => topic.id))
    expect(exercises.every((exercise) => topicIDs.has(exercise.topic as number))).toBe(true)
  })

  test("brings the fixture's topics' grammar examples, 10 each in Wörter's order, and its examples' grammar topics", async () => {
    const fake = createFakePayload()

    await seedFixtureWords(fake.payload)

    const topics = fake.docs('grammar-topics')
    const examples = fake.docs('examples')
    const grammarExamples = examples.filter((example) => example.grammarTopic)
    expect(grammarExamples).toHaveLength(topics.length * 10)
    for (const topic of topics) {
      const own = grammarExamples.filter((example) => example.grammarTopic === topic.id)
      expect(own.map((example) => example.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
      expect(own.every((example) => !example.word && (example.grammarTopics as number[]).includes(topic.id))).toBe(true)
    }
    const topicIDs = new Set(topics.map((topic) => topic.id))
    const labelled = examples.filter((example) => example.word && (example.grammarTopics as number[]).length > 0)
    expect(labelled.length).toBeGreaterThan(100)
    expect(labelled.every((example) => (example.grammarTopics as number[]).every((id) => topicIDs.has(id)))).toBe(true)
  })

  test('replaces the old hand-written seed words and is a no-op the second time', async () => {
    const fake = createFakePayload({
      words: [
        { id: 1, slug: 'machen' },
        { id: 2, slug: 'der-termin' },
      ],
    })

    expect((await seedFixtureWords(fake.payload)).removedSeedWords).toEqual([
      'der-termin',
      'machen',
    ])
    expect(await seedFixtureWords(fake.payload)).toMatchObject({
      created: 0,
      grammarExercises: { created: 0, untouched: 867 },
      grammarTopics: { created: 0, untouched: 32 },
      removedSeedWords: [],
      untouched: 111,
    })
    expect(fake.docs('words')).toHaveLength(111)
  })

  test('records on its import run how long reading the fixture and loading each collection took, as the import command does', async () => {
    const fake = createFakePayload()

    await seedFixtureWords(fake.payload)

    const [run] = fake.docs('import-runs')
    expect(run.bundleDurationMs).toEqual(expect.any(Number))
    expect(run.prepareDurationMs ?? null).toBeNull()
    expect((run.counts as { durationMs: unknown }[]).every((count) => typeof count.durationMs === 'number')).toBe(true)
  })

  test('over a database that holds the full import, archives nothing and leaves every word as it is', async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    // The full import: the fixture's words and the rest of Wörter.
    const fixture = readBundle(seedFixtureDirectory)
    const rest: PreparedWord = {
      ...fixture.collections.words[0],
      batch: 151,
      headword: 'der Zusammenhalt',
      importKey: 'Zusammenhalt|noun',
      lemma: 'Zusammenhalt',
      rank: 15_033,
      slug: 'der-zusammenhalt',
    }
    // The grammar topics Wörter finds in the fixture's examples that the fixture does not hold (#42).
    const fixtureTopics = new Set(fixture.collections['grammar-topics'].map((topic) => topic.importKey))
    const otherTopics = [
      ...new Set(fixture.collections.examples.flatMap((example) => example.grammarTopics ?? [])),
    ].filter((topic) => !fixtureTopics.has(topic))
    expect(otherTopics.length).toBeGreaterThan(0)
    const fullImport = {
      ...fixture,
      collections: {
        ...fixture.collections,
        batches: [...fixture.collections.batches, { ...fixture.collections.batches[0], batch: 151, importKey: '151' }],
        'grammar-topics': [
          ...fixture.collections['grammar-topics'],
          ...otherTopics.map((topic, index) => ({
            ...fixture.collections['grammar-topics'][0],
            importKey: topic,
            order: 100 + index,
            prerequisites: [],
            slug: topic,
          })),
        ],
        words: [...fixture.collections.words, rest],
      },
      manifest: { ...fixture.manifest, subset: false },
    }
    await loadBundle(fake.payload, fullImport)
    const words = fake.docs('words').map((word) => structuredClone(word))
    const batches = fake.docs('batches').map((batch) => structuredClone(batch))
    const examples = fake.docs('examples').map((example) => structuredClone(example))
    fake.spies.update.mockClear()

    const summary = await seedFixtureWords(fake.payload)

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('words')).toEqual(words)
    expect(fake.docs('batches')).toEqual(batches)
    // The examples keep the grammar topics the full import found in them, beyond the fixture's (#42).
    expect(fake.docs('examples')).toEqual(examples)
    expect(fake.docs('import-runs').at(-1)?.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'examples', updated: 0 })]),
    )
    expect(fake.docs('import-runs').at(-1)).toMatchObject({ archived: [] })
    expect(summary).toMatchObject({ created: 0, removedSeedWords: [], untouched: fixture.collections.words.length })
  })
})
