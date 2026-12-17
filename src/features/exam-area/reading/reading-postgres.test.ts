// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { ReadingService } from './service'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Reading practice (#139) on a real Postgres: what a page of a reading task gets. */
describe.skipIf(!process.env.DATABASE_URL)('reading practice (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let service: ReadingService
  let ids: Record<string, number>
  const now = new Date('2026-06-01T10:00:00Z')

  const word = (lemma: string, meanings: string[], extra: object = {}) =>
    payload.create({
      collection: 'words',
      data: {
        _status: 'published', cefrLevel: 'A1', english: { meanings: meanings.map((meaning) => ({ meaning })) }, headword: lemma, lemma,
        review: { banglaReviewed: false, englishReviewed: true, germanReviewed: true }, slug: lemma.toLowerCase(), wordType: 'adjective', ...extra,
      } as never,
      overrideAccess: true,
    })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('reading139'))
    const learner: ApiAccount = await restApi(payload).account('reading-learner', 'learner')
    const copy = bundleCopy()
    for (const part of [1, 2, 4, 5]) {
      copy.write(`tasks/frei-${part}.json`, { ...copy.read(`tasks/beispiel-lesen-${part}.json`), key: `frei-${part}`, pool: 'practice' })
    }
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', pagination: false })
    ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    await word('kalt', ['cold', 'chilly', 'frigid', 'icy'])
    await word('warm', ['warm'], { formsSeen: ['warmes'] })
    await word('leider', ['unfortunately'], { lifecycleStatus: 'archived' })
    const { readingServiceFor } = await import('./service')
    service = readingServiceFor({ id: learner.id }, async () => payload)
  }, 240_000)
  afterAll(() => close?.())

  const begin = async (key: string, mode: 'exam' | 'practice') => {
    const id = await service.items.begin(ids[key], mode, now)
    const view = await service.attempt(id, now)
    if (!view) throw new Error(`could not begin ${key}`)
    return view
  }
  const wordsIn = (view: Awaited<ReturnType<typeof begin>>) => view.texts.flatMap(({ pieces }) => pieces.flatMap(({ text, word: linked }) => (linked ? [[text, linked.slug]] : [])))

  test('in practice the words that Vashabid has can be tapped, after checking too', async () => {
    const view = await begin('beispiel-lesen-3', 'practice')
    expect(wordsIn(view)).toEqual([['kalt', 'kalt'], ['warmes', 'warm']])
    expect(view.texts[0].pieces.map(({ text }) => text).join('')).toContain('Die Wohnungen bleiben in dieser Zeit leider kalt, warmes Wasser haben Sie')

    await service.items.finish(view.id, {}, now)
    const finished = await service.attempt(view.id, now)
    expect(finished?.texts[0].pieces.filter(({ proves }) => proves).map(({ text }) => text).join('')).toBe('warmes Wasser haben Sie aber wie immer')
    expect(finished && wordsIn(finished)).toEqual([['kalt', 'kalt'], ['warmes', 'warm']])
  })

  test('under exam conditions there are no words to tap', async () => {
    expect(wordsIn(await begin('beispiel-lesen-3', 'exam'))).toEqual([])
    expect(wordsIn(await begin('frei-4', 'exam'))).toEqual([])
  })

  test('a tapped word has its meanings, the first three; a retired or unknown one has none', async () => {
    expect(await service.wordMeaning('kalt')).toMatchObject({ headword: 'kalt', slug: 'kalt', support: { bangla: null, english: 'cold, chilly, frigid' } })
    for (const nothing of ['leider', 'nicht-da', '', 5, null]) expect(await service.wordMeaning(nothing)).toBeNull()
  })

  test('no page of an open attempt holds a right answer, an explanation or the title, in any of the five parts', async () => {
    for (const key of ['frei-1', 'frei-2', 'beispiel-lesen-3', 'frei-4', 'frei-5']) {
      const { items, title } = await payload.findByID({ collection: 'exam-tasks', id: ids[key] })
      const view = JSON.stringify(await begin(key, 'practice'))
      for (const { explanation } of items ?? []) {
        for (const text of [explanation.english, explanation.german]) expect(view).not.toContain(JSON.stringify(text).slice(1, -1))
      }
      expect(view).not.toContain(title)
      expect(view).not.toMatch(/"(answer|right|results|explanation|checked|isRight|proves)":/)
    }
  })

  test('the gaps of a letter stand in its text', async () => {
    const { texts } = await begin('frei-5', 'practice')
    expect(texts[0].pieces.flatMap(({ gap }) => gap ?? [])).toEqual([1, 2, 3, 4, 5, 6])
    expect(JSON.stringify(texts)).not.toContain('{{')
  })
})
