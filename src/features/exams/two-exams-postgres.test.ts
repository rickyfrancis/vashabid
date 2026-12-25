// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { loadExampleCatalogue } from '@/lib/lid-import/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { ExamKey } from './registry'

/**
 * Two exams with content of their own, side by side on a real Postgres (#214): each reader gets only its exam's. The
 * second exam here is `lid`, given the example bundle a second time.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('content of two exams (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  const get = async () => payload
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('two_exams'))
    const dtz = bundleCopy()
    dtz.addWholeForm(1)
    await loadExamBundle(payload, readExamBundle(dtz.directory))
    dtz.drop()
    const other = bundleCopy()
    other.addWholeForm(2)
    other.write('bundle.json', { exam: 'lid' })
    other.removeAudio()
    await loadExamBundle(payload, readExamBundle(other.directory))
    other.drop()
    await loadExampleCatalogue(payload)
  }, 240_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  type Collection = 'exam-phrases' | 'exam-strategy-pages' | 'exam-study-letters' | 'exam-tasks'
  const idsOf = async (collection: Collection, exam: ExamKey, where: Record<string, unknown> = {}) =>
    (await payload.find({ collection, depth: 0, overrideAccess: true, pagination: false, sort: 'id', where: { and: [{ exam: { equals: exam } }, where as never] } })).docs.map(({ id }) => id)
  const both = [
    ['dtz-b1', 'lid'],
    ['lid', 'dtz-b1'],
  ] as const

  test.each(both)('%s: tasks and forms are its own, never %s’s', async (own, other) => {
    const { ExamService } = await import('@/features/exam/service')
    const service = new ExamService(get, own)
    const [mine] = await idsOf('exam-tasks', own)
    const [theirs] = await idsOf('exam-tasks', other)

    expect((await service.getTask(mine))?.id).toBe(mine)
    expect(await service.getTask(theirs)).toBeNull()
    expect(await service.getTaskWithAnswers(theirs, { retired: true })).toBeNull()
    expect((await service.getTasksWithAnswers([mine, theirs])).map(({ task }) => task.id)).toEqual([mine])
    const forms = (await service.listForms()).map(({ number }) => number)
    expect(forms).toEqual(own === 'dtz-b1' ? [1, 99] : [2, 99])
    const theirForm = (await payload.find({ collection: 'exam-forms', depth: 0, overrideAccess: true, where: { and: [{ exam: { equals: other } }, { number: { equals: 99 } }] } })).docs[0]
    expect((await service.formsByIds([theirForm.id])).size).toBe(0)
    const excerpt = await service.getForm(99, { excerpt: true })
    expect(excerpt?.kind).toBe('excerpt')
    if (excerpt?.kind === 'excerpt') expect(await idsOf('exam-tasks', own)).toEqual(expect.arrayContaining(excerpt.form.tasks.map(({ id }) => id)))
  })

  test.each(both)('%s: the lists of tasks to practise are its own', async (own) => {
    const { ItemTaskRepository } = await import('@/features/exam-area/item-tasks/repository')
    const { SpeakingTaskRepository } = await import('@/features/exam-area/speaking/repository')
    const { findLetterTasks } = await import('@/features/exam-area/writing/repository')
    const { isConversationTask } = await import('@/features/exam-area/speaking/conversation/service')
    const mine = await idsOf('exam-tasks', own, { pool: { equals: 'practice' } })
    const onlyMine = (ids: number[]) => {
      expect(ids.length).toBeGreaterThan(0)
      expect(mine).toEqual(expect.arrayContaining(ids))
    }

    onlyMine((await new ItemTaskRepository(get, own).findAll(['hoeren-1', 'lesen-1'])).map(({ id }) => id))
    onlyMine((await new SpeakingTaskRepository(get, own).findAll()).map(({ id }) => id))
    onlyMine((await findLetterTasks(payload, own)).map(({ id }) => id))
    const theirs = await idsOf('exam-tasks', own === 'lid' ? 'dtz-b1' : 'lid', { part: { equals: 'sprechen-3' } })
    expect(await isConversationTask(String(theirs[0]), get, own)).toBe(false)
    const [photoTask] = await idsOf('exam-tasks', own === 'lid' ? 'dtz-b1' : 'lid', { part: { equals: 'sprechen-2' } })
    expect(await new SpeakingTaskRepository(get, own).findPhoto(photoTask)).toBeNull()
  })

  test('the audio of one exam’s tasks is not offered to the other', async () => {
    const { ExamAudioRepository } = await import('@/features/exam-area/listening/audio-repository')
    const dtz = await idsOf('exam-tasks', 'dtz-b1')
    const own = [...(await new ExamAudioRepository(get, 'dtz-b1').lengths()).keys()]
    expect(own.length).toBeGreaterThan(0)
    expect(dtz).toEqual(expect.arrayContaining(own))
    expect((await new ExamAudioRepository(get, 'lid').lengths()).size).toBe(0)
  })

  test.each(both)('%s: study letters, strategy pages and phrases are its own', async (own, other) => {
    const { strategyPage, studyLetter, studyLetters, studyLetterView } = await import('@/features/exam/study')
    const { PayloadExamPhrases } = await import('@/features/learning/phrase-cards-repository')
    const { usefulPhrases } = await import('@/features/exam-area/speaking/conversation/feedback')
    const letters = await studyLetters(payload, own)
    expect(letters).toHaveLength(1)
    expect(await studyLetter(payload, letters[0].key, own)).not.toBeNull()
    const phrases = await idsOf('exam-phrases', own)
    const view = await studyLetterView(payload, letters[0].key, own)
    expect(view?.letter.key).toBe(letters[0].key)

    // A document only the other exam has is not there.
    const retitle = (collection: Collection, ids: number[], data: object) =>
      Promise.all(ids.map((id) => payload.update({ collection, data: data as never, id, overrideAccess: true })))
    await retitle('exam-strategy-pages', await idsOf('exam-strategy-pages', other), { title: `Of ${other}` })
    expect((await strategyPage(payload, 'schreiben', 'en', own))?.title).not.toBe(`Of ${other}`)
    expect((await strategyPage(payload, 'schreiben', 'en', other))?.title).toBe(`Of ${other}`)

    const listed = await new PayloadExamPhrases(get, own).findPhrases()
    expect(listed.map(({ id }) => id)).toEqual(phrases)
    const theirs = await idsOf('exam-phrases', other)
    expect(await new PayloadExamPhrases(get, own).findPhrase(theirs[0])).toBeNull()

    await payload.update({ collection: 'exam-phrases', data: { german: `Nur ${other}`, purpose: 'suggest' }, id: theirs[0], overrideAccess: true })
    const useful = (await usefulPhrases(get, own)).flatMap((group) => group.phrases.map(({ german }) => german))
    expect(useful).not.toContain(`Nur ${other}`)
  })

  test('the catalogue of questions is read by its exam', async () => {
    const { PayloadLidCatalogue } = await import('@/features/exam-area/lid/catalogue-repository')
    const lid = await new PayloadLidCatalogue(get).list(null)
    expect(lid.length).toBeGreaterThan(0)
    expect(await new PayloadLidCatalogue(get, 'dtz-b1').list(null)).toEqual([])
    expect(await new PayloadLidCatalogue(get, 'dtz-b1').views(lid.map(({ id }) => id), null, { retired: true })).toEqual([])
  })

  test('the exam word list is read by its exam', async () => {
    const { PayloadExamWords } = await import('@/features/exam-area/words/repository')
    const word = (await payload.create({
      collection: 'words',
      data: { _status: 'published', batch: 1, cefrLevel: 'A1', english: { meanings: [{ meaning: 'to live' }] }, headword: 'wohnen', lemma: 'wohnen', lifecycleStatus: 'active', slug: 'wohnen', wordType: 'verb' } as never,
      draft: false,
      overrideAccess: true,
    })) as { id: number }
    await payload.create({ collection: 'exam-list-entries', data: { _status: 'published', exam: 'lid', lemma: 'wohnen', lifecycleStatus: 'active', word: word.id, wordType: 'verb' } as never, overrideAccess: true })

    expect(await new PayloadExamWords(get, 'lid').findListWordIds()).toEqual([word.id])
    expect((await new PayloadExamWords(get, 'lid').findListWords()).map(({ wordId }) => wordId)).toEqual([word.id])
    expect(await new PayloadExamWords(get).findListWordIds()).toEqual([])
    expect(await new PayloadExamWords(get).findListWords()).toEqual([])
  })
})
