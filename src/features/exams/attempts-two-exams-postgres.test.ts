// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import type { ExamKey } from './registry'

/** Attempts of two exams by one learner, on a real Postgres (#214): every write names the exam, every read keeps to it. */
const url = process.env.DATABASE_URL
const now = new Date('2026-06-01T10:00:00Z')
const later = new Date('2026-06-01T11:00:00Z')

describe.skipIf(!url)('attempts of two exams (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let learner: { id: number }
  const get = async () => payload
  const tasks = {} as Record<ExamKey, number>
  const forms = {} as Record<ExamKey, number>
  /** A listening task of each exam. */
  const hoeren = {} as Record<ExamKey, number>
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('two_exams_attempts'))
    for (const exam of ['dtz-b1', 'lid'] as const) {
      const copy = bundleCopy()
      copy.write('bundle.json', { exam })
      await loadExamBundle(payload, readExamBundle(copy.directory))
      copy.drop()
      const where = { exam: { equals: exam } }
      tasks[exam] = (await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { and: [where, { importKey: { equals: 'beispiel-sprechen-1' } }] } })).docs[0].id
      hoeren[exam] = (await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { and: [where, { importKey: { equals: 'beispiel-hoeren-1' } }] } })).docs[0].id
      forms[exam] = (await payload.find({ collection: 'exam-forms', overrideAccess: true, where })).docs[0].id
    }
    learner = await payload.create({
      collection: 'users',
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { accountStatus: 'active', displayName: 'Learner', email: 'two-exams@example.com', password: 'a-long-enough-password', role: 'learner', supportMode: 'en', uiLocale: 'en' },
      overrideAccess: true,
    })
  }, 240_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    for (const collection of ['exam-attempts', 'exam-dictations'] as const) await payload.delete({ collection, overrideAccess: true, where: { id: { exists: true } } })
  })

  const stored = async () =>
    (await payload.find({ collection: 'exam-attempts', depth: 0, overrideAccess: true, pagination: false, sort: 'id' })).docs.map(({ exam, kind }) => `${kind} ${exam}`)

  test('speaking tasks and practice exams on paper', async () => {
    const { PayloadExamAttempts } = await import('@/features/exam-area/attempts-repository')
    const dtz = new PayloadExamAttempts(learner, get)
    const lid = new PayloadExamAttempts(learner, get, 'lid')
    await dtz.saveSpeaking(tasks['dtz-b1'], '2026-06-01')
    await lid.saveSpeaking(tasks.lid, '2026-06-02')
    const points = { 'hoeren-lesen': 20, schreiben: 10, sprechen: 40 }
    await lid.savePaper(null, { day: '2026-06-03', name: 'Of LiD', points })
    expect(await stored()).toEqual(['speaking dtz-b1', 'speaking lid', 'paper lid'])

    expect((await dtz.findSpeaking()).map(({ task }) => task)).toEqual([tasks['dtz-b1']])
    expect((await lid.findSpeaking()).map(({ task }) => task)).toEqual([tasks.lid])
    expect(await dtz.findPapers()).toEqual([])
    const [paper] = await lid.findPapers()
    expect(await dtz.savePaper(paper.id, { day: '2026-06-04', name: 'Changed', points })).toBe(false)
    expect(await dtz.deletePaper(paper.id)).toBe(false)
    expect((await lid.findPapers())[0].name).toBe('Of LiD')

    await dtz.savePaper(null, { day: '2026-06-05', name: 'Of DTZ', points })
    expect((await stored()).at(-1)).toBe('paper dtz-b1')
  })

  test('tasks with exam items', async () => {
    const { PayloadItemAttempts } = await import('@/features/exam-area/item-tasks/repository')
    const dtz = new PayloadItemAttempts(learner, get)
    const lid = new PayloadItemAttempts(learner, get, 'lid')
    const id = (await lid.begin({ asked: [0], deadline: null, mode: 'practice', now, part: 'hoeren-1', task: tasks.lid }))!
    expect(await stored()).toEqual(['items lid'])
    expect((await lid.findAll()).map((each) => each.id)).toEqual([id])
    expect(await dtz.findAll()).toEqual([])
    expect(await dtz.find(id)).toBeNull()
    expect(await dtz.save(id, { 0: { answer: 'a', at: now.getTime() } }, now)).toBeNull()
    await dtz.markPlayed(id, now)
    await dtz.finish(id, {}, () => ({ 0: true }), now)
    expect(await lid.find(id)).toMatchObject({ finishedAt: null, playedAt: null })

    await dtz.begin({ asked: [0], deadline: null, mode: 'practice', now, part: 'hoeren-1', task: tasks['dtz-b1'] })
    expect((await stored()).at(-1)).toBe('items dtz-b1')
  })

  test('mock exams, one open in each', async () => {
    const { PayloadMocks } = await import('@/features/exam-area/mock/repository')
    const { PayloadExamAttempts } = await import('@/features/exam-area/attempts-repository')
    const dtz = new PayloadMocks(learner, get)
    const lid = new PayloadMocks(learner, get, 'lid')
    const open = { deadline: later, now, section: 'hoeren' as const, tasks: [] }
    const theirs = await lid.begin({ ...open, form: forms.lid })
    expect(theirs.kind).toBe('begun')
    expect((await dtz.begin({ ...open, form: forms['dtz-b1'] })).kind).toBe('begun')
    expect(await stored()).toEqual(['mock lid', 'mock dtz-b1'])
    expect((await dtz.findAll()).map((mock) => mock.id)).not.toContain(theirs.mock)
    expect(await dtz.find(theirs.mock)).toBeNull()
    expect(await dtz.save(theirs.mock, 'hoeren', { 1: { answer: 'a', at: now.getTime() } }, now)).toBeNull()
    expect(await lid.find(theirs.mock)).not.toBeNull()

    await payload.delete({ collection: 'exam-attempts', overrideAccess: true, where: { exam: { equals: 'dtz-b1' } } })
    expect(await new PayloadExamAttempts(learner, get).latestMockDay()).toBeNull()
    expect(await new PayloadExamAttempts(learner, get, 'lid').latestMockDay()).toBe('2026-06-01')
    expect((await dtz.typeSheet({ answers: {}, form: forms['dtz-b1'], now, points: 0, results: {}, tasks: [] })).kind).toBe('typed')
    expect((await stored()).at(-1)).toBe('mock dtz-b1')
  })

  test('a test "Leben in Deutschland" is an attempt of the exam lid', async () => {
    const { PayloadLidTests } = await import('@/features/exam-area/lid/test-repository')
    const tests = new PayloadLidTests(learner, get)
    const other = new PayloadLidTests(learner, get, 'dtz-b1')
    const id = await tests.begin({ asked: [1], deadline: later, now })
    expect(await stored()).toEqual(['lid lid'])
    expect((await tests.findOpen())?.id).toBe(id)
    expect(await other.findOpen()).toBeNull()
    expect(await other.find(id)).toBeNull()
    expect(await other.hasAsked(1)).toBe(false)
    expect(await other.finish(id, {}, {}, now)).toBe(false)
    expect(await tests.finish(id, {}, {}, now)).toBe(true)
    expect((await tests.findFinished(5)).length).toBe(1)
    expect(await other.findFinished(5)).toEqual([])
  })

  test('Payload gives a test "Leben in Deutschland" its exam, and takes no other for one', async () => {
    const create = (data: Record<string, unknown>) =>
      payload.create({ collection: 'exam-attempts', data: { day: now.toISOString(), learner: learner.id, ...data } as never, overrideAccess: true })
    const made = await create({ kind: 'lid' })
    expect(made.exam).toBe('lid')
    await expect(create({ exam: 'dtz-b1', kind: 'lid' })).rejects.toThrow('Exam')
    await expect(payload.update({ collection: 'exam-attempts', data: { exam: 'dtz-b1' }, id: made.id, overrideAccess: true })).rejects.toThrow('Exam')
    expect((await create({ kind: 'paper' })).exam).toBe('dtz-b1')
    expect((await create({ exam: 'lid', kind: 'paper' })).exam).toBe('lid')
    expect(await stored()).toEqual(['lid lid', 'paper dtz-b1', 'paper lid'])
  })

  test('readiness counts the exam and the test "Leben in Deutschland", never a third exam’s results', async () => {
    const { PayloadExamAttempts } = await import('@/features/exam-area/attempts-repository')
    const { PayloadReadinessEvidence } = await import('@/features/exam-area/readiness/evidence-repository')
    const { PayloadLidTests } = await import('@/features/exam-area/lid/test-repository')
    const points = { 'hoeren-lesen': null, schreiben: 10, sprechen: null }
    await new PayloadExamAttempts(learner, get).savePaper(null, { day: '2026-06-01', name: 'own', points })
    await new PayloadExamAttempts(learner, get, 'lid').savePaper(null, { day: '2026-06-02', name: 'other', points })
    const tests = new PayloadLidTests(learner, get)
    await tests.finish(await tests.begin({ asked: [1], deadline: later, now }), {}, {}, now)

    const evidence = await new PayloadReadinessEvidence(learner, get).evidence()
    expect(evidence.map(({ area, day }) => `${area} ${day}`)).toEqual(['lid 2026-06-01', 'schreiben 2026-06-01'])
  })

  test('the tasks finished on a day are those of the exam and the test', async () => {
    const { finishedOn } = await import('@/features/exam-area/finished-today.server')
    const { PayloadItemAttempts } = await import('@/features/exam-area/item-tasks/repository')
    const { PayloadExamAttempts } = await import('@/features/exam-area/attempts-repository')
    for (const exam of ['lid', 'dtz-b1'] as const) {
      const attempts = new PayloadItemAttempts(learner, get, exam)
      const id = (await attempts.begin({ asked: [0], deadline: null, mode: 'practice', now, part: 'hoeren-1', task: hoeren[exam] }))!
      await attempts.finish(id, { 0: { answer: 'a', at: now.getTime() } }, () => ({ 0: true }), now)
      await new PayloadExamAttempts(learner, get, exam).saveSpeaking(tasks[exam], '2026-06-01')
    }
    expect((await finishedOn(learner, '2026-06-01', get)).map(({ href }) => href)).toEqual([
      `/exam/practise/listening/${hoeren['dtz-b1']}`,
      `/exam/practise/speaking/${tasks['dtz-b1']}`,
    ])
  })

  const taskOf = async (exam: ExamKey, key: string) =>
    (await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { and: [{ exam: { equals: exam } }, { importKey: { equals: key } }] } })).docs[0].id
  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute(q: unknown): Promise<unknown> } }).drizzle.execute(query)

  test('a letter ticks off the day only where its task is of the exam', async () => {
    const { finishedOn } = await import('@/features/exam-area/finished-today.server')
    const own = await taskOf('dtz-b1', 'beispiel-schreiben')
    for (const task of [await taskOf('lid', 'beispiel-schreiben'), own]) {
      await run(sql`INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "handed_in_at", "updated_at", "created_at")
        VALUES (${learner.id}, ${task}, 1, 1, 'practice', 'done', '{}'::jsonb, 'Text', 'r', ${now.toISOString()}::timestamptz, now(), now())`)
    }
    expect((await finishedOn(learner, '2026-06-01', get)).map(({ href }) => href)).toEqual([`/exam/practise/writing/${own}`])
    await run(sql`DELETE FROM "exam_submissions"`)
  })

  test('the speaking tasks of a closed mock are those of the exam', async () => {
    const { SpokenAnswerRepository } = await import('@/features/exam-area/speaking/practice/repository')
    const { PayloadMocks } = await import('@/features/exam-area/mock/repository')
    const task = tasks['dtz-b1']
    const { mock } = await new PayloadMocks(learner, get).typeSheet({ answers: {}, form: forms['dtz-b1'], now, points: 0, results: {}, tasks: [{ id: task, items: 0, part: 'sprechen-1' }] })
    expect((await new SpokenAnswerRepository(learner, get).tasksOfClosedMock(mock)).map(({ id }) => id)).toEqual([task])
    expect(await new SpokenAnswerRepository(learner, get, 'lid').tasksOfClosedMock(mock)).toEqual([])
  })

  test('an exam phrase is found by its key in its exam', async () => {
    const { findPhraseId } = await import('@/features/exam-area/study/study.server')
    const { docs } = await payload.find({ collection: 'exam-phrases', overrideAccess: true, sort: 'id', where: { exam: { equals: 'lid' } } })
    const key = docs[0].importKey!
    const own = await findPhraseId(key, 'dtz-b1', get)
    expect(await findPhraseId(key, 'lid', get)).toBe(docs[0].id)
    expect(own).not.toBeNull()
    expect(own).not.toBe(docs[0].id)
  })

  test('dictation is kept and read with its exam', async () => {
    const { dictationServiceFor } = await import('@/features/exam-area/dictation/service')
    const { PayloadItemAttempts } = await import('@/features/exam-area/item-tasks/repository')
    const task = hoeren['dtz-b1']
    const attempts = new PayloadItemAttempts(learner, get)
    const id = (await attempts.begin({ asked: [0], deadline: null, mode: 'practice', now, part: 'hoeren-1', task }))!
    await attempts.finish(id, { 0: { answer: 'a', at: now.getTime() } }, () => ({ 0: true }), now)
    const service = dictationServiceFor({ id: learner.id }, get)
    const [place] = (await (await import('@/features/exam-area/listening/audio-repository').then((m) => new m.ExamAudioRepository(get))).of(task))!.sentences
    expect(await service.check(task, place.place, 'something', now)).not.toBeNull()
    const { docs } = await payload.find({ collection: 'exam-dictations', depth: 0, overrideAccess: true })
    expect(docs.map(({ exam }) => exam)).toEqual(['dtz-b1'])
  })

  test('the phrases for the day come from the phrase cards of the exam', async () => {
    const { PayloadDayPhrases } = await import('@/features/exam-area/day/phrases-repository')
    await payload.delete({ collection: 'review-cards', overrideAccess: true, where: { id: { exists: true } } })
    const phraseOf = async (exam: ExamKey) => (await payload.find({ collection: 'exam-phrases', overrideAccess: true, sort: 'id', where: { exam: { equals: exam } } })).docs[0].id
    for (const exam of ['lid', 'dtz-b1'] as const) {
      await payload.create({ collection: 'review-cards', data: { cardType: 'phrase', due: now.toISOString(), learner: learner.id, phrase: await phraseOf(exam), difficulty: 0, elapsedDays: 0, lapses: 0, learningStep: 0, reps: 0, scheduledDays: 0, stability: 0, state: 'new' } as never, overrideAccess: true })
    }
    expect((await new PayloadDayPhrases(learner, get).list()).all.map(({ id }) => id)).toEqual([await phraseOf('dtz-b1')])
    expect((await new PayloadDayPhrases(learner, get, 'lid').list()).all.map(({ id }) => id)).toEqual([await phraseOf('lid')])
  })
})
