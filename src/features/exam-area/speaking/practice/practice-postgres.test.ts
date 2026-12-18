// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { tone } from '@/features/voice-samples/test-support/tones'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { fakeHeard, FakeSpeechToText } from '@/lib/speech/fake'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { SpeakingPracticeService } from './service'
import type { TranscriptionRunner } from './transcriber'

/** Speaking practice with recordings (#149) on a real Postgres, with the example's tasks, a fake speech service and a fake AI. */
describe.skipIf(!process.env.DATABASE_URL)('speaking practice with recordings (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let speech: FakeSpeechToText
  let serviceOf: (account: TestAccount, options?: { features?: ('ai' | 'exam')[]; speech?: FakeSpeechToText | null }) => SpeakingPracticeService
  let transcriber: () => TranscriptionRunner
  let ids: Record<string, number>
  let learner: TestAccount
  let number = 0
  const transcribeSoon = vi.fn()
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-speaking-practice-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('speaking149'))
    const [{ speakingPracticeFor }, { TranscriptionRunner: Runner }] = await Promise.all([import('./service'), import('./transcriber')])
    const getPayload = async () => payload
    serviceOf = (account, options = {}) =>
      speakingPracticeFor(
        { accountStatus: 'active', features: options.features ?? ['ai', 'exam'], id: account.id },
        { payload: getPayload, speech: () => ('speech' in options ? (options.speech ?? null) : speech), transcribeSoon },
      )
    transcriber = () => new Runner({ payload: getPayload, speech: () => speech })

    const copy = bundleCopy()
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', limit: 100, pagination: false })
    ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    number += 1
    transcribeSoon.mockReset()
    speech = new FakeSpeechToText()
    learner = await createAccount(payload, `Speaker ${number}`, { features: ['ai', 'exam'] })
  })

  const partOne = () => ids['beispiel-sprechen-1-praxis']
  const run = (query: ReturnType<typeof sql>) =>
    (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)
  const cleanUp = async (now: Date) => (await import('./clean-up')).cleanUpSpeaking({ now: () => now, payload: async () => payload })
  const filesNow = () => (existsSync(path.join(media, 'speaking-recordings')) ? readdirSync(path.join(media, 'speaking-recordings')) : [])

  async function begun(service = serviceOf(learner), task = partOne()) {
    await service.begin(task)
    return (await service.open(task))!.answer!
  }
  const record = (service: SpeakingPracticeService, answer: number, index: number, take = `take-${index}`, bytes = tone('webm')) =>
    service.record({ answer, bytes, index, kind: 'step', seconds: 3, take })

  describe('the steps of a task', () => {
    test('show one question at a time: the next only once the one before is answered', async () => {
      const service = serviceOf(learner)
      const before = (await service.open(partOne()))!
      expect(before.answer).toBeNull()
      expect(before.task).toMatchObject({ part: 'sprechen-1', points: ['Name', 'Herkunft', 'Wohnort', 'Beruf', 'Familie', 'Hobbys'] })
      expect(JSON.stringify(before)).not.toContain('Fahrrad')

      const answer = await begun(service)
      expect(answer.stepCount).toBe(3)
      expect(answer.steps.map(({ question, stage }) => [stage, question])).toEqual([
        ['1A', 'Bitte stellen Sie sich vor. Die Wörter auf dem Blatt helfen Ihnen.'],
      ])

      expect(await record(service, answer.id, 0)).toMatchObject({ kind: 'recorded' })
      const after = (await service.open(partOne()))!.answer!
      expect(after.steps.map(({ stage }) => stage)).toEqual(['1A', '1B'])
      expect(after.steps[1].question).toBe('Sie fahren gern Fahrrad. Wohin fahren Sie am liebsten?')
      expect(JSON.stringify(after)).not.toContain('was kochen Sie')
      expect(after.steps[0].recording).toMatchObject({ seconds: 3, transcription: 'waiting' })
      expect(transcribeSoon).toHaveBeenCalled()
      expect(filesNow().length).toBeGreaterThan(0)
    })

    test('can not be skipped, and a step can be recorded again before it is confirmed', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      const files = filesNow().length
      expect(await record(service, id, 1)).toEqual({ kind: 'refused', reason: 'invalid' })
      await record(service, id, 0, 'first')
      // The answer to the first try got lost: the same recording again changes nothing.
      expect(await record(service, id, 0, 'first')).toMatchObject({ kind: 'recorded' })
      expect(filesNow()).toHaveLength(files + 1)
      await record(service, id, 0, 'second')
      expect(filesNow()).toHaveLength(files + 1)
      const { recording } = (await service.open(partOne()))!.answer!.steps[0]
      expect(recording?.transcription).toBe('waiting')
    })
  })
  describe('the transcript', () => {
    test('is written in the background, and the learner sees it with the sound beside it', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      await transcriber().work()

      const { recording } = (await service.open(partOne()))!.answer!.steps[0]
      expect(recording).toMatchObject({
        confirmed: false,
        hasSound: true,
        heardText: 'Ich heiße Ada und wohne seit drei Jahren in Kassel. Ich arbeite als Köchin in einem Restaurant.',
        text: 'Ich heiße Ada und wohne seit drei Jahren in Kassel. Ich arbeite als Köchin in einem Restaurant.',
        transcription: 'done',
      })
      expect(recording?.revision).toEqual(expect.any(String))
      // Every recording that waited, of earlier tests too: all of them the same tone.
      expect(speech.received.map((sent) => Buffer.from(sent).equals(tone('webm')))).toContain(true)
      const sound = await service.sound(recording!.id)
      expect(sound && Buffer.from(sound.bytes)).toEqual(tone('webm'))
      // Nobody else hears it.
      expect(await serviceOf(await createAccount(payload, `Listener ${number}`, { features: ['exam'] })).sound(recording!.id)).toBeNull()
    })

    test('that failed can be asked for again, and nothing is lost meanwhile', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      speech.next = { kind: 'not-available' }
      await transcriber().work()
      const failed = (await service.open(partOne()))!.answer!.steps[0].recording!
      expect(failed).toMatchObject({ failure: 'not-available', hasSound: true, transcription: 'failed' })

      speech.next = { heard: fakeHeard('Ich heiße Ada.'), kind: 'heard' }
      await service.transcribeAgain(failed.id)
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.transcription).toBe('waiting')
      await transcriber().work()
      expect((await service.open(partOne()))!.answer!.steps[0].recording).toMatchObject({ text: 'Ich heiße Ada.', transcription: 'done' })
    })

    test('of a recording that a stopped server was writing is written again', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      await run(sql`UPDATE "exam_recordings" SET "transcription" = 'running', "lease" = 'gone', "lease_until" = now() - interval '1 minute' WHERE "answer_id" = ${id}`)
      await transcriber().work()
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.transcription).toBe('done')
    })
  })

  describe('a corrected transcript', () => {
    async function transcribed(service = serviceOf(learner)) {
      const { id } = await begun(service)
      await record(service, id, 0)
      await transcriber().work()
      return (await service.open(partOne()))!.answer!.steps[0].recording!
    }

    test('is kept, and confirming it deletes the sound; the transcript stays', async () => {
      const service = serviceOf(learner)
      const heard = await transcribed(service)
      const files = filesNow().length
      const text = 'Ich heiße Ada und wohne seit drei Jahre in Kassel. Ich arbeite als Köchin in einem Restaurant.'
      expect(await service.correct({ base: heard.revision, recording: heard.id, revision: 'w1-1', text })).toEqual({ kind: 'saved' })
      const kept = (await service.open(partOne()))!.answer!.steps[0].recording!
      expect(kept).toMatchObject({ confirmed: true, hasSound: false, heardText: heard.heardText, revision: 'w1-1', text })
      expect(filesNow()).toHaveLength(files - 1)
      expect(await service.sound(heard.id)).toBeNull()
      // It can still be corrected while the answer is not handed in.
      expect(await service.correct({ base: 'w1-1', recording: heard.id, revision: 'w1-2', text: 'Ich heiße Ada.' })).toEqual({ kind: 'saved' })
    })

    test('that two windows change is never overwritten silently: the second learns the other text', async () => {
      const service = serviceOf(learner)
      const heard = await transcribed(service)
      expect(await service.correct({ base: heard.revision, recording: heard.id, revision: 'a-1', text: 'Erstes Fenster.' })).toEqual({ kind: 'saved' })
      expect(await service.correct({ base: heard.revision, recording: heard.id, revision: 'b-1', text: 'Zweites Fenster.' })).toEqual({
        kind: 'other-copy',
        revision: 'a-1',
        text: 'Erstes Fenster.',
      })
      // The answer to a save got lost: the same save again is fine.
      expect(await service.correct({ base: heard.revision, recording: heard.id, revision: 'a-1', text: 'Erstes Fenster.' })).toEqual({ kind: 'saved' })
      // Who chose after seeing both builds on the other one.
      expect(await service.correct({ base: 'a-1', recording: heard.id, revision: 'b-2', text: 'Zweites Fenster.' })).toEqual({ kind: 'saved' })
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.text).toBe('Zweites Fenster.')
    })

    test('is not taken before the transcript is there, from somebody else, or when it is far too long', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      const waiting = (await service.open(partOne()))!.answer!.steps[0].recording!
      expect(await service.correct({ base: null, recording: waiting.id, revision: 'x-1', text: 'Hallo.' })).toEqual({ kind: 'closed' })
      await transcriber().work()
      const done = (await service.open(partOne()))!.answer!.steps[0].recording!
      const stranger = serviceOf(await createAccount(payload, `Stranger ${number}`, { features: ['exam'] }))
      expect(await stranger.correct({ base: done.revision, recording: done.id, revision: 'x-1', text: 'Hallo.' })).toEqual({ kind: 'closed' })
      expect(await service.correct({ base: done.revision, recording: done.id, revision: 'x-1', text: 'a'.repeat(5_001) })).toEqual({ kind: 'not-taken' })
      expect(await service.correct({ base: done.revision, recording: done.id, revision: 'x 1', text: 'Hallo.' })).toEqual({ kind: 'not-taken' })
    })
  })

  describe('the sound', () => {
    test('goes after 7 days at the latest, also without a confirmed transcript, and so does any file without a recording', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      await transcriber().work()
      const { id: recording } = (await service.open(partOne()))!.answer!.steps[0].recording!
      const stray = path.join(media, 'speaking-recordings', 'stray.webm')
      writeFileSync(stray, 'x')
      utimesSync(stray, new Date(Date.now() - 2 * 60 * 60 * 1000), new Date(Date.now() - 2 * 60 * 60 * 1000))

      await cleanUp(new Date(Date.now() + 6 * 24 * 60 * 60 * 1000))
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.hasSound).toBe(true)
      expect(existsSync(stray)).toBe(false)
      await cleanUp(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 60_000))
      const kept = (await service.open(partOne()))!.answer!.steps[0].recording!
      expect(kept).toMatchObject({ hasSound: false, text: expect.stringContaining('Ich heiße Ada') })
      expect(await service.sound(recording)).toBeNull()
    })
  })
})

