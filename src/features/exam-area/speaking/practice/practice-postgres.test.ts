// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { tone } from '@/features/voice-samples/test-support/tones'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { FakeSpeechToText } from '@/lib/speech/fake'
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
    serviceOf = (account, { features = ['ai', 'exam'], speech: given = speech } = {}) =>
      speakingPracticeFor({ accountStatus: 'active', features, id: account.id }, { payload: getPayload, speech: () => given, transcribeSoon })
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
})
