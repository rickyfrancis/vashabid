// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import { tone } from '@/features/voice-samples/test-support/tones'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import type { AiService } from '@/lib/ai/service'
import { fakeHeard, FakeSpeechToText } from '@/lib/speech/fake'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { SpeakingPracticeService } from './service'
import type { GradingRunner } from '../../writing/runner'
import type { TranscriptionRunner } from './transcriber'

/** Speaking practice with recordings (#149) on a real Postgres, with the example's tasks, a fake speech service and a fake AI. */
describe.skipIf(!process.env.DATABASE_URL)('speaking practice with recordings (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let speech: FakeSpeechToText
  let serviceOf: (account: TestAccount, options?: { features?: 'ai'[]; speech?: FakeSpeechToText | null }) => SpeakingPracticeService
  let transcriber: () => TranscriptionRunner
  let grader: () => GradingRunner
  let provider: FakeProvider
  let ai: AiService
  let makeAi: () => AiService
  let ids: Record<string, number>
  let learner: TestAccount
  let number = 0
  const transcribeSoon = vi.fn()
  const gradeSoon = vi.fn()
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-speaking-practice-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('speaking149'))
    const [{ speakingPracticeFor }, { TranscriptionRunner: Runner }, { GradingRunner: Grader }, { speakingDesk }, { AiService: Service }] = await Promise.all([
      import('./service'),
      import('./transcriber'),
      import('../../writing/runner'),
      import('./grader'),
      import('@/lib/ai/service'),
    ])
    const getPayload = async () => payload
    makeAi = () => new Service({ getPayload, limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 1_000 }, provider })
    grader = () => new Grader({ ai, desk: speakingDesk, payload: getPayload })
    serviceOf = (account, options = {}) =>
      speakingPracticeFor(
        { accountStatus: 'active', features: options.features ?? ['ai'], id: account.id },
        { ai: () => ai, gradeSoon, payload: getPayload, speech: () => ('speech' in options ? (options.speech ?? null) : speech), transcribeSoon },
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
    gradeSoon.mockReset()
    speech = new FakeSpeechToText()
    provider = new FakeProvider()
    ai = makeAi()
    learner = await createAccount(payload, `Speaker ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
  })

  const partOne = () => ids['beispiel-sprechen-1-praxis']
  const run = (query: ReturnType<typeof sql>) =>
    (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)
  const cleanUp = async (now: Date) => (await import('./clean-up')).cleanUpSpeaking({ now: () => now, payload: async () => payload })
  const gradings = async () => (await payload.count({ collection: 'ai-usage', where: { and: [{ learner: { equals: learner.id } }, { purpose: { equals: 'grading' } }] } })).totalDocs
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

    test('a model answer reaches the page only for a step that is answered, and for every step without a speech service (#170)', async () => {
      const service = serviceOf(learner)
      const models = async (of: SpeakingPracticeService) => (await of.open(partOne()))!.task.steps.map(({ model }) => model.length > 0)
      expect(await models(service)).toEqual([])

      const answer = await begun(service)
      expect(await models(service)).toEqual([false])
      await record(service, answer.id, 0)
      expect(await models(service)).toEqual([true, false])

      const other = await createAccount(payload, `Another speaker ${number}`, { exams: ['dtz-b1', 'lid'], features: [] })
      expect(await models(serviceOf(other, { features: [], speech: null }))).toEqual([true, true, true])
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
      expect(await serviceOf(await createAccount(payload, `Listener ${number}`, { exams: ['dtz-b1', 'lid'], features: [] })).sound(recording!.id)).toBeNull()
    })

    test('that failed can be asked for again, and nothing is lost meanwhile', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      // What the service can not read is not tried again by itself.
      speech.next = { kind: 'not-audio' }
      await transcriber().work()
      const failed = (await service.open(partOne()))!.answer!.steps[0].recording!
      expect(failed).toMatchObject({ failure: 'not-audio', hasSound: true, transcription: 'failed' })

      speech.next = { heard: fakeHeard('Ich heiße Ada.'), kind: 'heard' }
      await service.transcribeAgain(failed.id)
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.transcription).toBe('waiting')
      await transcriber().work()
      expect((await service.open(partOne()))!.answer!.steps[0].recording).toMatchObject({ text: 'Ich heiße Ada.', transcription: 'done' })
    })

    test('waits while the service is busy, loading or slow, is tried again later, and fails only after 5 tries (fix 1)', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      const recordingNow = async () => (await service.open(partOne()))!.answer!.steps[0].recording!
      const later = () => run(sql`UPDATE "exam_recordings" SET "try_after" = now() - interval '1 second' WHERE "answer_id" = ${id}`)
      for (const busy of [{ kind: 'not-available' }, { kind: 'failed' }] as const) {
        speech.next = busy
        const sentBefore = speech.received.length
        await transcriber().work()
        expect(await recordingNow()).toMatchObject({ transcription: 'waiting' })
        // Not again at once: the next try comes later.
        await transcriber().work()
        expect(speech.received.length - sentBefore).toBe(1)
        await later()
      }
      // Only answers of a working service count as tries (fix 2): one so far.
      speech.next = { kind: 'failed' }
      for (let tries = 2; tries <= 5; tries += 1) {
        expect((await recordingNow()).transcription).toBe('waiting')
        await transcriber().work()
        await later()
      }
      expect(await recordingNow()).toMatchObject({ failure: 'failed', hasSound: true, transcription: 'failed' })

      // Asked for again by the learner, it gets 5 more tries.
      await service.transcribeAgain((await recordingNow()).id)
      await transcriber().work()
      expect((await recordingNow()).transcription).toBe('waiting')
      speech.next = { heard: fakeHeard('Ich heiße Ada.'), kind: 'heard' }
      await later()
      await transcriber().work()
      expect(await recordingNow()).toMatchObject({ text: 'Ich heiße Ada.', transcription: 'done' })
    })

    test('waits through an outage of the service however long, tried again every few minutes, and is written after it (fix 2)', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      const recordingNow = async () => (await service.open(partOne()))!.answer!.steps[0].recording!
      speech.next = { kind: 'not-available' }
      for (let outage = 1; outage <= 10; outage += 1) {
        await transcriber().work()
        expect((await recordingNow()).transcription).toBe('waiting')
        // The next try comes later: after as long as it has waited, from 1 to 8 minutes.
        const {
          rows: [row],
        } = await run(sql`SELECT EXTRACT(EPOCH FROM "try_after" - now()) AS "wait", "tries" FROM "exam_recordings" WHERE "answer_id" = ${id}`)
        expect(Number(row.tries)).toBe(0)
        expect(Number(row.wait)).toBeGreaterThan(50)
        expect(Number(row.wait)).toBeLessThanOrEqual(8 * 60)
        // As if it had waited longer each time.
        await run(sql`UPDATE "exam_recordings" SET "try_after" = now() - interval '1 second', "sent_at" = "sent_at" - interval '2 minutes' WHERE "answer_id" = ${id}`)
      }
      const {
        rows: [longest],
      } = await run(sql`SELECT "sent_at" < now() - interval '15 minutes' AS "long" FROM "exam_recordings" WHERE "answer_id" = ${id}`)
      expect(longest.long).toBe(true)
      speech.next = { heard: fakeHeard('Ich heiße Ada.'), kind: 'heard' }
      await transcriber().work()
      expect(await recordingNow()).toMatchObject({ text: 'Ich heiße Ada.', transcription: 'done' })
    })

    test('fails at once for sound too long, or far longer or shorter than the page said (fix 1)', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      const recordingNow = async () => (await service.open(partOne()))!.answer!.steps[0].recording!
      speech.next = { kind: 'too-long' }
      await record(service, id, 0)
      await transcriber().work()
      expect(await recordingNow()).toMatchObject({ failure: 'too-long', transcription: 'failed' })

      // The page said 3 seconds; the service heard a minute.
      speech.next = { heard: { ...fakeHeard(), seconds: 60 }, kind: 'heard' }
      await record(service, id, 0, 'longer', tone('webm'))
      await transcriber().work()
      expect(await recordingNow()).toMatchObject({ failure: 'wrong-length', heardText: null, transcription: 'failed' })

      // A few seconds off are how browsers measure.
      speech.next = { heard: { ...fakeHeard(), seconds: 9 }, kind: 'heard' }
      await record(service, id, 0, 'about-right', tone('webm'))
      await transcriber().work()
      expect((await recordingNow()).transcription).toBe('done')
    })

    test('started twice in one process sends one recording at a time (fix 1)', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      // A second recording waits, of somebody else.
      const other = serviceOf(await createAccount(payload, `Other speaker ${number}`, { exams: ['dtz-b1', 'lid'], features: [] }))
      await record(other, (await begun(other)).id, 0)
      let atOnce = 0
      let most = 0
      const slow = {
        async transcribe() {
          atOnce += 1
          most = Math.max(most, atOnce)
          await new Promise((resolve) => setTimeout(resolve, 50))
          atOnce -= 1
          return { heard: fakeHeard(), kind: 'heard' as const }
        },
      }
      const { TranscriptionRunner: Runner } = await import('./transcriber')
      const runner = () => new Runner({ payload: async () => payload, speech: () => slow })
      await Promise.all([runner().work(), runner().work(), runner().work()])
      expect(most).toBe(1)
      expect((await service.open(partOne()))!.answer!.steps[0].recording!.transcription).toBe('done')
    })

    test('waits while its learner may not use the exam area, and is written once they may again (fix 1)', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      const recordingNow = async () => (await service.open(partOne()))!.answer!.steps[0].recording!
      const changes: { accountStatus?: 'suspended'; exams?: [] }[] = [{ exams: [] }, { accountStatus: 'suspended' }]
      for (const change of changes) {
        await payload.update({ collection: 'users', data: change, id: learner.id, overrideAccess: true })
        await transcriber().work()
        expect((await recordingNow()).transcription).toBe('waiting')
        await payload.update({ collection: 'users', data: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: ['ai'] }, id: learner.id, overrideAccess: true })
      }
      await transcriber().work()
      expect((await recordingNow()).transcription).toBe('done')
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
      const stranger = serviceOf(await createAccount(payload, `Stranger ${number}`, { exams: ['dtz-b1', 'lid'], features: [] }))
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
  describe('feedback', () => {
    /** Records, transcribes and confirms every step of the task of Teil 1. */
    async function answered(service: SpeakingPracticeService, texts = ['Ich heiße Ada und komme aus Lagos. Ich wohne in Kassel und arbeite als Köchin.', 'Am liebsten fahre ich am Fluss, weil es dort ruhig ist.', 'Ich koche gern Reis mit Bohnen.']) {
      const { id } = await begun(service)
      for (const [index, text] of texts.entries()) {
        await record(service, id, index)
        await transcriber().work()
        const { recording } = (await service.open(partOne()))!.answer!.steps[index]
        expect(await service.correct({ base: recording!.revision, recording: recording!.id, revision: `w-${index}`, text })).toEqual({ kind: 'saved' })
      }
      return id
    }

    test('of very few words: without AI the plain feedback, with AI too short under 10 words, and graded from 10 (fix 1)', async () => {
      const few = ['Ich heiße Ada.', 'Am Fluss.', 'Reis.']
      // 6 words, without AI: what was said, not a grade of 0 points.
      const plain = serviceOf(learner, { features: [] })
      expect(await plain.handIn(await answered(plain, few))).toEqual({ kind: 'handed-in' })
      expect((await plain.open(partOne()))!.answer).toMatchObject({ failure: 'not-allowed', feedback: { grade: null }, state: 'failed' })

      const withAi = async (texts: string[], name: string) => {
        const speaker = await createAccount(payload, `${name} ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
        await ai.giveConsent(speaker, 'fake')
        const service = serviceOf(speaker)
        expect(await service.handIn(await answered(service, texts))).toEqual({ kind: 'handed-in' })
        return (await service.open(partOne()))!.answer!
      }
      // 9 words: too few to ask anybody.
      expect(await withAi(['Ich heiße Ada.', 'Ich fahre gern Rad.', 'Reis.'], 'Nine Words')).toMatchObject({ feedback: { grade: { zero: 'too-short' } }, state: 'done' })
      // 10 words: asked.
      const asked = await withAi(['Ich heiße Ada.', 'Ich fahre gern Rad.', 'Reis mit Bohnen.'], 'Ten Words')
      expect(asked.state).toBe('waiting')
      // Graded by nobody here: the tests after this one grade their own.
      await run(sql`UPDATE "exam_speaking_answers" SET "state" = 'failed', "failure" = 'failed' WHERE "id" = ${asked.id}`)
    })

    test('can not be asked for before every transcript is confirmed', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      expect(await service.handIn(id)).toEqual({ kind: 'not-ready' })
      expect((await service.open(partOne()))!.answer!.state).toBe('draft')
    })

    test('without AI: the confirmed transcript, the checklist, words per minute and long pauses, and a model answer', async () => {
      const service = serviceOf(learner, { features: [] })
      const id = await answered(service)
      expect(await service.handIn(id)).toEqual({ kind: 'handed-in' })
      const { answer } = (await service.open(partOne()))!
      expect(answer).toMatchObject({ failure: 'not-allowed', state: 'failed' })
      expect(answer!.steps).toHaveLength(3)
      expect(answer!.feedback).toMatchObject({
        checklist: ['Name', 'Herkunft', 'Wohnort', 'Beruf', 'Familie', 'Hobbys'],
        grade: null,
        // The fake hears 17 words from 0.3 to 11.2 seconds, with one pause of 2.6 seconds, in each recording.
        measures: { longestPause: 2.6, longPauses: 3, words: 51, wordsPerMinute: 94 },
      })
      expect(answer!.feedback!.steps.map(({ text }) => text)).toEqual([
        'Ich heiße Ada und komme aus Lagos. Ich wohne in Kassel und arbeite als Köchin.',
        'Am liebsten fahre ich am Fluss, weil es dort ruhig ist.',
        'Ich koche gern Reis mit Bohnen.',
      ])
      expect(answer!.feedback!.steps[1].model.join(' ')).toContain('am Fluss entlang')

      // Results: one answer is not enough yet, and its speed is there.
      const { 'sprechen-1': progress } = await service.progress()
      expect(progress).toMatchObject({ answers: 1, isEnough: false, latest: null, speed: [{ wordsPerMinute: 94 }] })
      const stranger = await createAccount(payload, `Stranger ${number}`, { exams: ['dtz-b1', 'lid'], features: [] })
      expect((await serviceOf(stranger).progress())['sprechen-1'].answers).toBe(0)
    })

    test('the task can be practised again once an answer is finished, and the first stays as it was (fix 1)', async () => {
      const service = serviceOf(learner, { features: [] })
      const first = await answered(service)
      // Nothing new while the answer is still open.
      await service.begin(partOne())
      expect((await service.open(partOne()))!.answer!.id).toBe(first)
      expect(await service.handIn(first)).toEqual({ kind: 'handed-in' })

      await service.begin(partOne())
      const { answer } = (await service.open(partOne()))!
      expect(answer).toMatchObject({ feedback: null, state: 'draft' })
      expect(answer!.steps.every(({ recording }) => recording === null)).toBe(true)
      expect(answer!.id).not.toBe(first)
      // Asked twice, it is still one new round.
      await service.begin(partOne())
      expect((await service.open(partOne()))!.answer!.id).toBe(answer!.id)
      const { 'sprechen-1': progress } = await service.progress()
      expect(progress.answers).toBe(1)
    })

    test('with AI: one grading request with the confirmed text only, and points for each criterion', async () => {
      const service = serviceOf(learner)
      await ai.giveConsent(learner, 'fake')
      const id = await answered(service)
      const confirmed = ['Ich heiße Ada und komme aus Lagos. Ich wohne in Kassel und arbeite als Köchin.', 'Am liebsten fahre ich am Fluss, weil es dort ruhig ist.', 'Ich koche gern Reis mit Bohnen.']
      const judged = (level: string, quote: string) => ({ level, quotes: [quote], reason: { english: 'Why.', german: 'Warum.' } })
      provider.next = {
        outcome: 'answered',
        text: JSON.stringify({
          aboutTask: true,
          better: [{ better: 'Am liebsten fahre ich am Fluss entlang, weil es dort ruhig ist.', quote: 'fahre ich am Fluss', why: { english: 'Entlang.', german: 'Entlang.' } }],
          correctness: judged('A2-good', 'komme aus Lagos'),
          fluency: judged('B1', 'Ich koche gern'),
          mistakes: [],
          tasks: { '1A': judged('B1-good', 'Ich heiße Ada'), '1B': judged('B1', 'weil es dort ruhig ist') },
          vocabulary: judged('B1', 'arbeite als Köchin'),
        }),
      }
      expect(await service.handIn(id)).toEqual({ kind: 'handed-in' })
      expect((await service.open(partOne()))!.answer!.state).toBe('waiting')
      expect(gradeSoon).toHaveBeenCalled()
      // Twice by accident: handed in once.
      expect(await service.handIn(id)).toEqual({ kind: 'handed-in' })
      await Promise.all([grader().work(), grader().work()])

      expect(await gradings()).toBe(1)
      const sent = JSON.stringify(provider.last)
      for (const text of confirmed) expect(sent).toContain(JSON.stringify(text).slice(1, -1))
      expect(sent).not.toContain('Ich arbeite als Köchin in einem Restaurant')
      expect(provider.last?.purpose).toBe('grading')

      const { answer } = (await service.open(partOne()))!
      expect(answer!.state).toBe('done')
      expect(answer!.feedback!.grade!.criteria.map(({ criterion, points }) => [criterion, points])).toEqual([
        ['1A', 5],
        ['1B', 4],
        ['fluency', 8],
        ['correctness', 9],
        ['vocabulary', 12],
      ])
      expect(answer!.feedback!.grade!.better).toHaveLength(1)

      // Say it again: only that sentence is recorded and transcribed, and nothing is graded again.
      const files = filesNow().length
      const again = (index: number) => service.record({ answer: id, bytes: tone('webm'), index, kind: 'again', seconds: 4, take: `again-${index}` })
      expect(await again(1)).toEqual({ kind: 'refused', reason: 'invalid' })
      expect(await again(0)).toMatchObject({ kind: 'recorded' })
      speech.next = { heard: fakeHeard('Am liebsten fahre ich am Fluss.'), kind: 'heard' }
      await transcriber().work()
      const [said] = (await service.open(partOne()))!.answer!.feedback!.again
      expect(said).toMatchObject({ better: 'Am liebsten fahre ich am Fluss entlang, weil es dort ruhig ist.', said: 'Am liebsten fahre ich am Fluss.', transcription: 'done' })
      expect(said.difference.filter(({ kind }) => kind !== 'same').map(({ word }) => word)).toEqual(['entlang,', 'weil', 'es', 'dort', 'ruhig', 'ist.'])
      expect(filesNow()).toHaveLength(files)
      expect(await gradings()).toBe(1)
    })

    test('a better sentence can be said again only once there is one', async () => {
      const service = serviceOf(learner, { features: [] })
      const id = await answered(service)
      await service.handIn(id)
      expect(await service.record({ answer: id, bytes: tone('webm'), index: 0, kind: 'again', seconds: 4, take: 'again-0' })).toEqual({ kind: 'refused', reason: 'closed' })
      expect((await service.open(partOne()))!.answer!.feedback!.again).toEqual([])
    })

    test('is not mistaken for a letter of the same learner graded meanwhile (fix 1)', async () => {
      const service = serviceOf(learner)
      await ai.giveConsent(learner, 'fake')
      const id = await answered(service)
      await service.handIn(id)
      // A server took the answer and stopped before it sent anything; meanwhile a letter of the learner was graded.
      await run(sql`UPDATE "exam_speaking_answers" SET "state" = 'running', "lease" = 'stopped', "claimed_at" = now() - interval '5 minutes',
        "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
      await payload.create({
        collection: 'ai-usage',
        data: { cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.01, day: new Date().toISOString().slice(0, 10), inputTokens: 1, learner: learner.id,
          model: 'letter-model', outcome: 'answered', outputTokens: 1, provider: 'letter-provider', purpose: 'grading', work: 'exam_submissions:999' },
        overrideAccess: true,
      })
      // Taken back as unpaid, it is graded, with what was paid for it.
      provider.next = { outcome: 'refused' }
      await grader().work()
      const { rows: stored } = await run(sql`SELECT "state", "failure", "provider", "model" FROM "exam_speaking_answers" WHERE "id" = ${id}`)
      expect(stored[0]).toMatchObject({ failure: 'refused', state: 'failed' })
    })

    test('a paid grade keeps the provider and model that graded it, not those of another graded work (fix 1)', async () => {
      const service = serviceOf(learner)
      await ai.giveConsent(learner, 'fake')
      const id = await answered(service)
      await service.handIn(id)
      const judged = (level: string, quote: string) => ({ level, quotes: [quote], reason: { english: 'Why.', german: 'Warum.' } })
      provider.next = {
        outcome: 'answered',
        text: JSON.stringify({
          aboutTask: true,
          better: [],
          correctness: judged('A2', 'komme aus Lagos'),
          fluency: judged('B1', 'Ich koche gern'),
          mistakes: [],
          tasks: { '1A': judged('B1', 'Ich heiße Ada'), '1B': judged('B1', 'weil es dort ruhig ist') },
          vocabulary: judged('B1', 'arbeite als Köchin'),
        }),
      }
      // While this answer's grade is on its way, a letter of the learner is graded with another model and booked.
      const prepare = provider.prepare.bind(provider)
      provider.prepare = (request) => {
        const prepared = prepare(request)
        return {
          ...prepared,
          send: async (signal) => {
            const answer = await prepared.send(signal)
            await payload.create({
              collection: 'ai-usage',
              data: { cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.01, day: new Date().toISOString().slice(0, 10), inputTokens: 1, learner: learner.id,
                model: 'letter-model', outcome: 'answered', outputTokens: 1, provider: 'letter-provider', purpose: 'grading', work: 'exam_submissions:999' },
              overrideAccess: true,
            })
            return answer
          },
        }
      }
      await grader().work()
      const {
        rows: [row],
      } = await run(sql`SELECT "state", "provider", "model" FROM "exam_speaking_answers" WHERE "id" = ${id}`)
      expect(row).toEqual({ model: 'fake', provider: 'fake', state: 'done' })
    })

    test('a grade that failed is asked for again only when the learner wants it', async () => {
      const service = serviceOf(learner)
      await ai.giveConsent(learner, 'fake')
      const id = await answered(service)
      provider.next = { again: undefined, outcome: 'refused' }
      await service.handIn(id)
      await grader().work()
      expect((await service.open(partOne()))!.answer).toMatchObject({ failure: 'refused', state: 'failed' })
      await grader().work()
      expect(await gradings()).toBe(1)
      provider.next = { outcome: 'answered' }
      await service.gradeAgain(id)
      expect((await service.open(partOne()))!.answer!.state).toBe('waiting')
    })
  })

  describe('go with the account', () => {
    test('into the download: answers with their grade, recordings with their transcript and, while it is kept, their sound', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service)
      await record(service, id, 0)
      await transcriber().work()
      const { AccountService } = await import('@/features/account/service')
      let text = ''
      for await (const part of new AccountService(async () => payload).ownData({ accountStatus: 'active', id: learner.id, role: 'learner' })) text += part
      const data = JSON.parse(text)

      expect(data.examSpeakingAnswers).toEqual([expect.objectContaining({ id, round: 1, state: 'draft', task: expect.anything() })])
      expect(data.examRecordings).toEqual([
        expect.objectContaining({ heardText: fakeHeard().text, kind: 'step', sound: `data:audio/webm;base64,${tone('webm').toString('base64')}`, transcription: 'done' }),
      ])
      // The lease and the name of the file are the server's business.
      expect(data.examRecordings[0]).not.toHaveProperty('file')
      expect(data.examSpeakingAnswers[0]).not.toHaveProperty('lease')
    })

    test.each([
      [
        'the learner',
        async ({ email, id }: TestAccount) => {
          const { AccountService } = await import('@/features/account/service')
          expect(await new AccountService(async () => payload).deleteOwnAccount({ email, id }, PASSWORD)).toEqual({ kind: 'deleted' })
        },
      ],
      ['an admin', async ({ id }: TestAccount) => void (await payload.delete({ collection: 'users', id, overrideAccess: true }))],
    ])('out with the account when %s deletes it: rows and sound', async (_by, deleteAccount) => {
      const leaving = await createAccount(payload, `Leaving ${(number += 1)}`, { exams: ['dtz-b1', 'lid'], features: [] })
      const service = serviceOf(leaving)
      const { id } = await begun(service)
      const before = filesNow().length
      await record(service, id, 0)
      expect(filesNow()).toHaveLength(before + 1)

      await deleteAccount(leaving)

      const left = async (collection: 'exam-recordings' | 'exam-speaking-answers') =>
        (await payload.count({ collection, overrideAccess: true, where: { learner: { equals: leaving.id } } })).totalDocs
      expect([await left('exam-speaking-answers'), await left('exam-recordings')]).toEqual([0, 0])
      expect(filesNow()).toHaveLength(before)
    })
  })
})
