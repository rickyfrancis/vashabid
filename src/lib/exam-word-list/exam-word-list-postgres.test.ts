// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '../worter-import/test-support/real-payload'
import { readExamWordList } from './list-file'
import { listWordIdsCache } from './list-word-ids-cache'
import { formatListImport, loadExamWordList } from './load'

/** The exam word list's import on a real Postgres. Runs where a database server is configured (locally `.env.local`). */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>

describe.skipIf(!url)('the exam word list import (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let directory: string
  const id: Record<string, number> = {}

  async function word(slug: string, lemma: string, wordType: string, data: Data = {}) {
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: slug }] },
        headword: lemma,
        lemma,
        slug,
        wordType,
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[slug] = doc.id
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('exam_word_list'))
    await word('die-miete', 'Miete', 'noun', { importKey: 'Miete|noun', rank: 900 })
    await word('erfahren', 'erfahren', 'verb', { importKey: 'erfahren|verb', rank: 700 })
    await word('erfahren-adjective', 'erfahren', 'adjective', { importKey: 'erfahren|adjective', rank: 2000 })
    // Two words with one lemma and word type: one from Wörter, one written in Vashabid.
    await word('die-bank', 'Bank', 'noun', { importKey: 'Bank|noun', rank: 800 })
    await word('die-bank-2', 'Bank', 'noun')
    await word('alt', 'alt', 'adjective', { lifecycleStatus: 'archived' })
  }, 180_000)

  afterAll(async () => {
    await close?.()
  })

  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'exam-word-list-'))
    await payload.delete({ collection: 'exam-list-entries', overrideAccess: true, where: { id: { exists: true } } })
  })
  afterEach(() => rmSync(directory, { force: true, recursive: true }))

  function listFile(...lines: string[]) {
    const file = path.join(directory, 'list.csv')
    writeFileSync(file, ['lemma,wordType,topics,word', ...lines].join('\n'))
    return readExamWordList(file)
  }

  async function entries() {
    const { docs } = await payload.find({
      collection: 'exam-list-entries',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      sort: 'importKey',
    })
    return docs.map((doc) => {
      const entry = doc as unknown as Data
      return { importKey: entry.importKey, lifecycleStatus: entry.lifecycleStatus, topics: entry.topics, word: entry.word ?? null }
    })
  }

  const wordsUpdatedAt = async () =>
    (await payload.find({ collection: 'words', depth: 0, overrideAccess: true, pagination: false, sort: 'id' })).docs.map(
      ({ updatedAt }) => updatedAt,
    )

  test('matches entries by lemma and word type in a collection of their own, and reports what matched more than one or none', async () => {
    const before = await wordsUpdatedAt()
    const result = await loadExamWordList(
      payload,
      listFile(
        'Miete,noun,wohnen',
        'erfahren,verb,arbeit;medien',
        'Bank,noun,banken',
        'Krankenkasse,noun,gesundheit;aemter',
        'alt,adjective,',
        'erfahren,adjective,person,die-miete',
      ),
    )

    expect(await entries()).toEqual([
      { importKey: 'Bank|noun', lifecycleStatus: 'active', topics: ['banken'], word: null },
      { importKey: 'Krankenkasse|noun', lifecycleStatus: 'active', topics: ['gesundheit', 'aemter'], word: null },
      { importKey: 'Miete|noun', lifecycleStatus: 'active', topics: ['wohnen'], word: id['die-miete'] },
      { importKey: 'alt|adjective', lifecycleStatus: 'active', topics: [], word: null },
      { importKey: 'erfahren|adjective', lifecycleStatus: 'active', topics: ['person'], word: null },
      { importKey: 'erfahren|verb', lifecycleStatus: 'active', topics: ['arbeit', 'medien'], word: id.erfahren },
    ])
    expect(await wordsUpdatedAt()).toEqual(before)
    expect(formatListImport(result)).toBe(
      [
        'List entries: 6 in the file, 2 matched a word, 1 matched more than one, 3 missing words.',
        'Stored: 6 created, 0 updated, 0 untouched, 0 retired, 0 import conflicts.',
        'Matched more than one word: name the one meant in the field "word" of its line:',
        '  line 4: Bank (noun): die-bank, die-bank-2',
        'Missing words: no active word has the lemma and word type of these entries:',
        '  line 5: Krankenkasse (noun)',
        '  line 6: alt (adjective)',
        '  line 7: erfahren (adjective): "die-miete" is no active word with this lemma and word type',
      ].join('\n'),
    )
  })

  test('the word named in the file settles a doubt', async () => {
    await loadExamWordList(payload, listFile('Bank,noun,banken,die-bank-2'))
    expect(await entries()).toEqual([
      { importKey: 'Bank|noun', lifecycleStatus: 'active', topics: ['banken'], word: id['die-bank-2'] },
    ])
  })

  test('importing the same file again changes nothing; an entry that left the file is retired and comes back with it', async () => {
    const whole = ['Miete,noun,wohnen', 'erfahren,verb,arbeit']
    await loadExamWordList(payload, listFile(...whole))
    const first = await payload.find({ collection: 'exam-list-entries', depth: 0, overrideAccess: true, pagination: false })

    const again = await loadExamWordList(payload, listFile(...whole))
    expect(again.counts).toMatchObject({ archived: 0, created: 0, untouched: 2, updated: 0 })
    const second = await payload.find({ collection: 'exam-list-entries', depth: 0, overrideAccess: true, pagination: false })
    expect(second.docs.map(({ updatedAt }) => updatedAt)).toEqual(first.docs.map(({ updatedAt }) => updatedAt))

    const shorter = await loadExamWordList(payload, listFile('Miete,noun,wohnen'))
    expect(shorter.counts).toMatchObject({ archived: 1, untouched: 1 })
    expect(formatListImport(shorter)).toContain('Retired, because they are no longer in the file:\n  erfahren|verb (erfahren (verb))')
    expect((await entries()).map(({ importKey, lifecycleStatus }) => [importKey, lifecycleStatus])).toEqual([
      ['Miete|noun', 'active'],
      ['erfahren|verb', 'archived'],
    ])

    await loadExamWordList(payload, listFile('Miete,noun,wohnen', 'erfahren,verb,arbeit;freizeit'))
    expect(await entries()).toEqual([
      { importKey: 'Miete|noun', lifecycleStatus: 'active', topics: ['wohnen'], word: id['die-miete'] },
      { importKey: 'erfahren|verb', lifecycleStatus: 'active', topics: ['arbeit', 'freizeit'], word: id.erfahren },
    ])
  })

  test('the seed loads the example list only where asked to, and stays away where a real list was imported', async () => {
    const { seedExamWordList } = await import('../payload/seed/seedExamWordList')
    const asked = { SEED_EXAMPLE_EXAM_WORD_LIST: 'true' }
    // The live site seeds too: without the flag it gets no invented list.
    expect(await seedExamWordList(payload, {})).toEqual({ created: 0, skipped: 'not-asked' })
    expect(await seedExamWordList(payload, { SEED_EXAMPLE_EXAM_WORD_LIST: '1' })).toEqual({ created: 0, skipped: 'not-asked' })
    expect(await entries()).toEqual([])

    expect(await seedExamWordList(payload, asked)).toMatchObject({ created: 24, skipped: false })
    expect(await seedExamWordList(payload, asked)).toMatchObject({ created: 0, skipped: false })

    await loadExamWordList(payload, listFile('Miete,noun,wohnen'))
    expect(await seedExamWordList(payload, asked)).toEqual({ created: 0, skipped: 'real-list' })
    expect((await entries()).filter(({ lifecycleStatus }) => lifecycleStatus === 'active')).toHaveLength(1)
  })

  test("an import forgets this process's list word ids of the exam path", async () => {
    const load = vi.fn(async () => [1, 2])
    listWordIdsCache().forget()
    await listWordIdsCache().get(load)
    await listWordIdsCache().get(load)
    expect(load).toHaveBeenCalledTimes(1)

    await loadExamWordList(payload, listFile('Miete,noun,wohnen'))
    await listWordIdsCache().get(load)
    expect(load).toHaveBeenCalledTimes(2)
  })

  test('a broken file imports nothing', async () => {
    await expect(loadExamWordList(payload, listFile('Miete,noun,wohnen', 'Arzt,nomen,gesundheit'))).rejects.toThrow(
      /line 3: error: wordType/,
    )
    expect(await entries()).toEqual([])
  })
})
