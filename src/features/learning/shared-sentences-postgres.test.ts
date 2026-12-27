// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { SharedSentencesPort } from './shared-sentences'

/**
 * The examples shared-sentence cards (#88) read, on a real Postgres: those
 * containing a card's word (through #24's token links), every token a word
 * of the vocabulary, published, active and no news sentence; and the words
 * their tokens link to. Runs where a database server is configured (CI has
 * one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('shared sentences (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let port: SharedSentencesPort
  /** The lookup as a session asks it: unless said, nothing hidden, no word being learnt, no pairs. */
  const find = (
    cardWordIds: number[],
    vocabulary: Set<number>,
    { hide = false, learning = new Set<number>(), linkedPairs = new Set<string>(), shownIds = [] as number[] } = {},
  ) => port.findSentences({ cardWordIds, hideVulgarAndOffensiveWords: hide, learning, linkedPairs, shownIds, vocabulary })
  const id: Record<string, number> = {}
  const example: Record<string, number> = {}

  async function word(lemma: string, wordType: string, data: Record<string, unknown> = {}) {
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        importKey: `${lemma}|${wordType}`,
        lemma,
        slug: lemma.toLowerCase(),
        wordType,
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[lemma] = doc.id
  }

  /** A sentence of space-separated words, each linked to the word of that lemma (or none: an unlinked token). */
  async function sentence(
    name: string,
    owner: string,
    words: string[],
    data: Record<string, unknown> = {},
  ) {
    let at = 0
    const tokenLinks = words.map((text) => {
      const link = { end: at + text.length, start: at, word: id[text] ?? null }
      at += text.length + 1
      return link
    })
    const doc = (await payload.create({
      collection: 'examples',
      data: {
        _status: 'published',
        english: { translation: `${name} (en)` },
        germanSentence: `${words.join(' ')}.`,
        kind: 'learner-sentence',
        order: 1,
        tokenLinks,
        word: id[owner],
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    example[name] = doc.id
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('sentences88'))
    const { PayloadSharedSentences } = await import('./shared-sentences-repository')
    port = new PayloadSharedSentences(async () => payload)

    for (const [lemma, type] of [
      ['Ich', 'pronoun'],
      ['habe', 'verb'],
      ['Angst', 'noun'],
      ['Hunger', 'noun'],
      ['vor', 'preposition'],
    ]) {
      await word(lemma, type)
    }
    await sentence('shared', 'habe', ['Ich', 'habe', 'Angst'])
    await sentence('unknown', 'habe', ['Ich', 'habe', 'Hunger', 'Angst'])
    await sentence('unlinked', 'Angst', ['Ich', 'Xyz', 'Angst'])
    await sentence('news', 'Angst', ['Ich', 'habe', 'Angst'], { kind: 'news-sentence' })
    await sentence('archived', 'Angst', ['Ich', 'habe', 'Angst'], { lifecycleStatus: 'archived' })
    await sentence('draft', 'Angst', ['Ich', 'habe', 'Angst'], { _status: 'draft' })
    await sentence('other', 'vor', ['Ich', 'habe', 'vor'])

    // Before the per-word limit (24): for each card word below, 24 of its own examples that are
    // no candidate (or the same sentence), ranked ahead of one that is.
    for (const [lemma, type, data] of [
      ['Wir', 'pronoun', {}],
      ['brauchen', 'verb', {}],
      ['mehr', 'adverb', {}],
      ['Zeit', 'noun', {}],
      ['Ruhe', 'noun', {}],
      ['Glück', 'noun', {}],
      ['Geld', 'noun', {}],
      ['Mist', 'noun', { usageLabels: ['vulgar'] }],
    ] as const) {
      await word(lemma, type, data)
    }
    for (let n = 1; n <= 24; n++) {
      // Two other words being learnt (brauchen, mehr): no candidate. Each a different sentence.
      await sentence(`zeit-${n}`, 'Zeit', ['Wir', 'brauchen', 'mehr', 'Zeit'], { germanSentence: `Wir brauchen mehr Zeit ${n}.`, order: n })
      // The same sentence 24 times (a text imported under many words).
      await sentence(`ruhe-${n}`, 'Ruhe', ['Wir', 'brauchen', 'Ruhe'], { germanSentence: ` Wir  brauchen Ruhe.`, order: n })
      // A hidden word in each.
      await sentence(`glueck-${n}`, 'Glück', ['Wir', 'Mist', 'Glück'], { germanSentence: `Wir Mist Glück ${n}.`, order: n })
      // No other word being learnt: plain sentences, after a shared one.
      await sentence(`geld-${n}`, 'Geld', ['Wir', 'Geld'], { germanSentence: `Wir Geld ${n}.`, order: n })
    }
    await sentence('zeit-valid', 'brauchen', ['Wir', 'brauchen', 'Zeit'], { order: 99 })
    await sentence('ruhe-other', 'Wir', ['Wir', 'Ruhe'], { order: 99 })
    await sentence('glueck-valid', 'Wir', ['Wir', 'Glück'], { order: 99 })
    await sentence('geld-shared', 'brauchen', ['Wir', 'brauchen', 'Geld'], { order: 99 })
  }, 240_000)

  afterAll(async () => {
    await close?.()
  })

  test("a card word's sentences whose every token is in the vocabulary, with the words they link to", async () => {
    const vocabulary = new Set([id.Ich, id.habe, id.Angst, id.vor])

    const { sentences, words } = await find([id.Angst], vocabulary)

    expect(sentences).toEqual([
      {
        englishTranslation: 'shared (en)',
        germanSentence: 'Ich habe Angst.',
        id: example.shared,
        kind: 'learner-sentence',
        meaningId: null,
        order: 1,
        ownerWordId: id.habe,
        tokenLinks: [
          { end: 3, start: 0, word: id.Ich },
          { end: 8, start: 4, word: id.habe },
          { end: 14, start: 9, word: id.Angst },
        ],
      },
    ])
    expect(words.map((word) => [word.id, word.slug, word.linkable]).sort()).toEqual(
      [
        [id.Ich, 'ich', true],
        [id.habe, 'habe', true],
        [id.Angst, 'angst', true],
      ].sort(),
    )
  })

  test('several card words in one query, each sentence once; none without card words', async () => {
    const vocabulary = new Set([id.Ich, id.habe, id.Angst, id.vor])

    const { sentences } = await find([id.Angst, id.habe, id.vor], vocabulary)

    expect(sentences.map((sentence) => sentence.id).sort()).toEqual([example.shared, example.other].sort())
    expect(await find([], vocabulary)).toEqual({ sentences: [], shown: [], words: [] })
  })

  describe('what is no candidate goes before the limit of 24 per card word', () => {
    const vocabulary = () => new Set([id.Wir, id.brauchen, id.mehr, id.Zeit, id.Ruhe, id.Glück, id.Geld, id.Mist])
    const learning = () => new Set([id.brauchen, id.mehr, id.Zeit, id.Ruhe, id.Glück, id.Geld])
    const ids = async (cardWord: number, hide = false) =>
      (await find([cardWord], vocabulary(), { hide, learning: learning() })).sentences.map((sentence) => sentence.id)

    test('24 sentences with two other words being learnt ahead of a shared one', async () => {
      expect(await ids(id.Zeit)).toEqual([example['zeit-valid']])
    })

    test('the same sentence 24 times ahead of another: each sentence once, the alternative kept', async () => {
      const found = await ids(id.Ruhe)

      expect(found).toHaveLength(2)
      expect(found).toContain(example['ruhe-other'])
    })

    test('24 sentences with a hidden word ahead of one without, when the learner hides them', async () => {
      expect(await ids(id.Glück, true)).toEqual([example['glueck-valid']])
      expect(await ids(id.Glück, false)).toHaveLength(24)
    })

    test('a shared sentence ranks ahead of 24 with no other word being learnt', async () => {
      expect(await ids(id.Geld)).toContain(example['geld-shared'])
    })
  })

  test('the text of the examples shown, whatever their state now, to tell which sentence they were', async () => {
    const vocabulary = new Set([id.Ich, id.habe, id.Angst, id.vor])

    const { shown } = await find([id.Angst], vocabulary, { shownIds: [example.archived, example.news] })

    expect(shown.sort((a, b) => Number(a.id) - Number(b.id))).toEqual(
      [
        { germanSentence: 'Ich habe Angst.', id: example.news },
        { germanSentence: 'Ich habe Angst.', id: example.archived },
      ].sort((a, b) => a.id - b.id),
    )
  })

  test('a shared sentence carries its Bangla only once it is reviewed (#43)', async () => {
    await word('Durst', 'noun')
    await word('Schlaf', 'noun')
    const bangla = { translation: 'আমার পিপাসা' }
    await sentence('durst', 'Durst', ['Ich', 'habe', 'Durst'], { bangla, review: { banglaReviewed: true } })
    await sentence('schlaf', 'Schlaf', ['Ich', 'habe', 'Schlaf'], { bangla })

    const { sentences } = await find([id.Durst, id.Schlaf], new Set([id.Ich, id.habe, id.Durst, id.Schlaf]))

    expect(sentences.map((entry) => [entry.germanSentence, entry.banglaTranslation])).toEqual([
      ['Ich habe Durst.', 'আমার পিপাসা'],
      ['Ich habe Schlaf.', undefined],
    ])
  })
})
