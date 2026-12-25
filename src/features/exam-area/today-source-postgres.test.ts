// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import type { Session } from '@/features/auth/types'
import { defaultLearningSetup } from '@/features/learning-options/options'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'
import type { DaySource } from './today-service'

// What a request brings: who asks, and their learning options.
const request = vi.hoisted(() => ({ getSession: vi.fn(), grammarPath: true, payload: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession: request.getSession }))
vi.mock('@/lib/payload/getPayload', () => ({ getPayloadClient: request.payload }))
vi.mock('@/features/learning-options/learning-setup.server', () => ({
  getLearningSetup: async () => ({ ...defaultLearningSetup, options: { ...defaultLearningSetup.options, grammarPath: request.grammarPath } }),
}))
// Keeps its snapshot after the response, and here there is none.
vi.mock('@/features/progress/progress.server', () => ({ beginProgressSnapshot: async () => () => {} }))

const text = { detail: 0, format: 0, mode: 'normal', style: '', text: 'Explained.', type: 'text', version: 1 }
const paragraph = { children: [text], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }
const explained = { root: { children: [paragraph], direction: null, format: '', indent: 0, type: 'root', version: 1 } }

/** What the site itself says there is to do on a day (#136), on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('where the plan for the day comes from (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let source: DaySource
  let speakingIds: Record<string, number>
  let learnerId: number
  const topicIds: Record<string, number> = {}
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-today-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('source136'))
    request.payload.mockResolvedValue(payload)
    const learner = await restApi(payload).account('source-learner', 'learner')
    learnerId = Number(learner.id)
    const session = { profile: null, user: { accountStatus: 'active', exams: ['lid'], id: learner.id, role: 'learner' } } as unknown as Session
    request.getSession.mockResolvedValue(session)

    for (const [order, slug] of ['without-exercises', 'with-exercises', 'later'].entries()) {
      const { id } = await payload.create({
        collection: 'grammar-topics',
        data: {
          _status: 'published',
          cefrLevel: 'A1',
          english: { explanations: [{ explanation: explained }] },
          englishTitle: slug,
          lifecycleStatus: 'active',
          name: slug,
          order,
          slug,
          summary: 'Explained.',
        } as never,
        draft: false,
      })
      topicIds[slug] = id
    }
    for (const slug of ['with-exercises', 'later']) {
      await payload.create({
        collection: 'grammar-exercises',
        data: { _status: 'published', answers: [{ answer: 'ein' }], exerciseType: 'fill-in', grading: 'exact', order: 1, prompt: 'Das ist ___ Haus.', set: 'a', importKey: `exercise-${slug}`, lifecycleStatus: 'active', topic: topicIds[slug] } as never,
        draft: false,
      })
    }

    const copy = bundleCopy()
    for (const part of [1, 3]) {
      copy.write(`tasks/frei-${part}.json`, { ...copy.read(`tasks/beispiel-sprechen-${part}.json`), key: `frei-${part}`, pool: 'practice' })
    }
    // This one's own tasks of Teil 1 and 3 for practice (`frei-1`, `frei-3`) are the only ones.
    copy.remove('tasks/beispiel-sprechen-1-praxis.json')
    copy.remove('tasks/beispiel-sprechen-3-praxis.json')
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', pagination: false })
    speakingIds = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))

    const { sourceFor } = await import('./today.server')
    source = sourceFor(session)
  }, 240_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })
  beforeEach(() => void (request.grammarPath = true))

  test('speaking: the parts take turns from day to day, and the task of the plan stays while it is there', async () => {
    const days = ['2026-06-01', '2026-06-02', '2026-06-03']
    const tasks = await Promise.all(days.map((day) => source.speaking(day, null)))
    expect(tasks.map((task) => task?.part).sort()).toEqual(['sprechen-1', 'sprechen-2', 'sprechen-3'])
    expect(tasks.map((task) => task?.id).sort()).toEqual([speakingIds['beispiel-sprechen-2'], speakingIds['frei-1'], speakingIds['frei-3']].sort())

    for (const day of days) expect(await source.speaking(day, tasks[0])).toEqual(tasks[0])
    expect(await source.speaking(days[1], { id: 999_999, part: 'sprechen-1' })).toEqual(tasks[1])
  })

  test('reading: there is a task of the part that needs it most, and the one of the plan stays (#139)', async () => {
    const kept = { id: speakingIds['beispiel-lesen-3'], part: 'lesen-3' as const }
    expect(await source.lesen(null)).toEqual(kept)
    expect(await source.lesen(kept)).toEqual(kept)
    expect(await source.lesen({ id: 999_999, part: 'lesen-1' })).toEqual(kept)
  })

  test('listening: a task with its recording, of the part that needs it most, and the one of the plan stays (#146)', async () => {
    const kept = { id: speakingIds['beispiel-hoeren-1'], part: 'hoeren-1' as const }
    expect(await source.hoeren(null)).toEqual(kept)
    expect(await source.hoeren(kept)).toEqual(kept)
    expect(await source.hoeren({ id: speakingIds['beispiel-lesen-3'], part: 'lesen-3' })).toEqual(kept)
  })

  test('grammar: a topic that can only be marked as done comes only where the grammar path offers that', async () => {
    expect(await source.grammar(null)).toEqual({ name: 'without-exercises', slug: 'without-exercises' })
    request.grammarPath = false
    expect(await source.grammar(null)).toEqual({ name: 'with-exercises', slug: 'with-exercises' })
  })

  test('grammar: the topic with the most mistake cards of the last 14 days comes first (#147)', async () => {
    const { PayloadMistakeCards } = await import('@/features/learning/mistake-cards')
    const cards = new PayloadMistakeCards({ id: learnerId }, async () => payload)
    const card = (source: string, topic: number, daysAgo: number) =>
      cards.make(
        { better: 'Besser.', passage: 'Falsch.', source, topic, why: { english: 'Why.', german: 'Warum.' } },
        { now: new Date(Date.now() - daysAgo * 24 * 60 * 60_000), topic: 'keep' },
      )
    await card('letter:1:0', topicIds.later, 1)
    await card('letter:1:1', topicIds['with-exercises'], 20)
    await card('letter:1:2', topicIds['with-exercises'], 15)
    expect(await source.grammar(null)).toEqual({ name: 'later', slug: 'later' })
    // Older ones don't count: two of 'with-exercises' from 15 and 20 days ago are fewer than one now.
    await card('letter:1:3', topicIds['with-exercises'], 13)
    await card('letter:1:4', topicIds['with-exercises'], 0)
    expect(await source.grammar(null)).toEqual({ name: 'with-exercises', slug: 'with-exercises' })
    for (const index of [0, 1, 2, 3, 4]) await cards.takeBack(`letter:1:${index}`)
    expect(await source.grammar(null)).toEqual({ name: 'without-exercises', slug: 'without-exercises' })
  })

  test('grammar: the topic of the plan stays until it is withdrawn', async () => {
    const kept = { name: 'later', slug: 'later' }
    expect(await source.grammar(kept)).toEqual(kept)
    await payload.update({ collection: 'grammar-topics', data: { _status: 'draft' } as never, id: topicIds.later })
    expect(await source.grammar(kept)).toEqual({ name: 'without-exercises', slug: 'without-exercises' })
  })

  test('without words, cards and sentences there is nothing of them', async () => {
    const now = new Date('2026-06-01T10:00:00Z')
    expect(await source.cards('2026-06-01')).toBe(0)
    expect(await source.nextCards(now, '2026-06-01')).toBeNull()
    expect(await source.readingBatch(null)).toBeNull()
    expect(await source.readingBatch(1)).toBeNull()
    expect(await source.shadowing()).toBe(false)
  })

  test('"Leben in Deutschland": there while the catalogue has questions and its day has not passed; first before the German test (#152)', async () => {
    const day = '2026-06-01'
    expect(await source.lid(day)).toBeNull()
    const { loadExampleCatalogue } = await import('@/lib/lid-import/load')
    await loadExampleCatalogue(payload)
    expect(await source.lid(day)).toEqual({ first: false })

    const { PayloadExamProfiles } = await import('./profile-repository')
    const profiles = new PayloadExamProfiles({ id: learnerId }, async () => payload)
    await profiles.saveProfile({ examDate: '2026-09-01', minutesPerDay: null })
    await profiles.saveLid({ date: '2026-07-01', state: null })
    expect(await source.lid(day)).toEqual({ first: true })
    await profiles.saveLid({ date: '2026-10-01', state: null })
    expect(await source.lid(day)).toEqual({ first: false })
    await profiles.saveLid({ date: '2026-05-31', state: null })
    expect(await source.lid(day)).toBeNull()
    await profiles.saveLid({ date: null, state: null })
  })

  test('"Leben in Deutschland" is no part of the plan of an account that may not use it (#213)', async () => {
    const { sourceFor } = await import('./today.server')
    const only = sourceFor({ profile: null, user: { accountStatus: 'active', exams: ['dtz-b1'], id: learnerId, role: 'learner' } } as unknown as Session)
    expect([source.takesLid, only.takesLid]).toEqual([true, false])
  })

  test('what was finished that day, as the plan leads to it: the learner’s own hand-ins with an answer (#170)', async () => {
    const make = (collection: string, data: Record<string, unknown>) => payload.create({ collection, data: { learner: learnerId, ...data }, overrideAccess: true } as never)
    const today = '2026-07-06'
    const at = '2026-07-06T10:00:00.000Z'
    const items = { answeredAt: {}, asked: [0], attemptNumber: 1, day: '2026-07-06T00:00:00.000Z', finishedAt: at, kind: 'items', mode: 'practice', results: {}, startedAt: at }
    const reading = speakingIds['beispiel-lesen-3']
    const listening = speakingIds['beispiel-hoeren-1']
    await make('exam-attempts', { ...items, answers: { 0: 'a' }, part: 'lesen-3', task: reading })
    // Without an answer, ended by the clock, or another day: not finished by the learner today.
    await make('exam-attempts', { ...items, answers: {}, part: 'hoeren-1', task: listening })
    await make('exam-attempts', { ...items, answers: { 0: 'a' }, attemptNumber: 2, deadline: at, mode: 'exam', part: 'hoeren-1', task: listening })
    await make('exam-attempts', { ...items, answers: { 0: 'a' }, attemptNumber: 3, day: '2026-07-05T00:00:00.000Z', finishedAt: '2026-07-05T10:00:00.000Z', part: 'hoeren-1', task: listening })
    await make('exam-attempts', { day: '2026-07-06T00:00:00.000Z', kind: 'speaking', task: speakingIds['frei-1'] })
    await make('grammar-done-marks', { done: true, topic: topicIds['with-exercises'] })

    // A letter handed in that day counts; a draft does not.
    const letter = { mode: 'practice', round: 1, task: listening, version: 1 }
    await make('exam-submissions', { ...letter, handedInAt: at, state: 'done' })
    await make('exam-submissions', { ...letter, round: 2, state: 'draft', task: reading })
    expect((await source.finished(today)).filter(({ kind }) => kind === 'writing')).toEqual([{ href: `/exams/dtz-b1/practise/writing/${listening}`, kind: 'writing' }])

    expect(await source.finished(today)).toEqual(expect.arrayContaining([
      { href: `/exams/dtz-b1/practise/reading/${reading}`, kind: 'lesen' },
      { href: `/exams/dtz-b1/practise/speaking/${speakingIds['frei-1']}`, kind: 'speaking' },
    ]))
    expect((await source.finished(today)).filter(({ kind }) => kind === 'hoeren')).toEqual([])
    // The mark is as old as this run.
    const { siteDay } = await import('./days')
    expect(await source.finished(siteDay(new Date()))).toContainEqual({ href: '/grammar/with-exercises', kind: 'grammar' })
  })
})
