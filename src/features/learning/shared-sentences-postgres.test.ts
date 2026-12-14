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
  const id: Record<string, number> = {}
  const example: Record<string, number> = {}

  async function word(lemma: string, wordType: string) {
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
  }, 120_000)

  afterAll(async () => {
    await close?.()
  })

  test("a card word's sentences whose every token is in the vocabulary, with the words they link to", async () => {
    const vocabulary = new Set([id.Ich, id.habe, id.Angst, id.vor])

    const { sentences, words } = await port.findSentences([id.Angst], vocabulary)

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

    const { sentences } = await port.findSentences([id.Angst, id.habe, id.vor], vocabulary)

    expect(sentences.map((sentence) => sentence.id).sort()).toEqual([example.shared, example.other].sort())
    expect(await port.findSentences([], vocabulary)).toEqual({ sentences: [], shown: [], words: [] })
  })

  test('the text of the examples shown, whatever their state now, to tell which sentence they were', async () => {
    const vocabulary = new Set([id.Ich, id.habe, id.Angst, id.vor])

    const { shown } = await port.findSentences([id.Angst], vocabulary, [example.archived, example.news])

    expect(shown.sort((a, b) => Number(a.id) - Number(b.id))).toEqual(
      [
        { germanSentence: 'Ich habe Angst.', id: example.news },
        { germanSentence: 'Ich habe Angst.', id: example.archived },
      ].sort((a, b) => a.id - b.id),
    )
  })
})
