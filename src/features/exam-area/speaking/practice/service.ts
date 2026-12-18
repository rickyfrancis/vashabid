import 'server-only'

import { after } from 'next/server'
import type { Payload } from 'payload'

import { practicePool } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
import type { SessionUser } from '@/features/auth/types'
import { audioTypeOf, type AudioType } from '@/features/voice-samples/audio-type'
import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { MAX_SAMPLE_BYTES, SECONDS_OF_GRACE } from '@/features/voice-samples/steps'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { speech as sharedSpeech, type SpeechToText } from '@/lib/speech'
import { SpeakingTaskRepository } from '../repository'
import { speakingFiles } from './files'
import { SpokenAnswerRepository, type SpokenAnswer, type StoredRecording } from './repository'
import { isRecordedPart, MAX_STEP_SECONDS, stepsOf, type RecordedPart, type Step } from './steps'
import { transcriptionRunner } from './transcriber'
import { storable } from '../../writing/letter'
import type { AnswerView, CorrectResult, PracticeView, RecordingView, RecordResult, SentRecording } from './types'

type Speaker = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const isIndex = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) < 100
const isTake = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,40}$/.test(value)

/** The sound is deleted this many days after sending at the latest; the transcript stays. */
export const SOUND_DAYS = 7
export const SOUND_MS = SOUND_DAYS * 24 * 60 * 60 * 1000
/** Far more than anybody says in two minutes. */
const MAX_TRANSCRIPT_LENGTH = 5_000

type Found = ExamTaskWithAnswers & { part: RecordedPart; steps: Step[] }

/** Speaking practice with recordings (#149) for one learner. Everything but the learner may come from a browser, so each method checks it. */
export class SpeakingPracticeService {
  private readonly answers: SpokenAnswerRepository
  private readonly exam: ExamService
  private readonly tasks: SpeakingTaskRepository

  constructor(
    private readonly speaker: Speaker,
    private readonly speech: () => null | SpeechToText,
    private readonly files: VoiceSampleFiles,
    private readonly transcribeSoon: () => void,
    payload: () => Promise<Payload>,
  ) {
    this.answers = new SpokenAnswerRepository(speaker, payload)
    this.exam = new ExamService(payload)
    this.tasks = new SpeakingTaskRepository(payload)
  }

  /** A task of Teil 1 or 2 with the learner's latest answer; null when there is none for practice. */
  async open(id: unknown): Promise<null | PracticeView> {
    const found = await this.task(id)
    if (!found) return null
    const { part, steps, task } = found
    const [latest] = await this.answers.answers(task.id)
    return {
      answer: latest ? await this.answerView(latest, steps) : null,
      canTranscribe: this.speech() !== null,
      task: {
        id: task.id,
        part,
        photo: part === 'sprechen-2' ? await this.tasks.findPhoto(task.id) : null,
        points: task.points,
        title: found.title,
        topic: task.topic,
      },
    }
  }

  async begin(id: unknown): Promise<void> {
    const found = await this.task(id)
    if (found && this.speech()) await this.answers.begin(found.task.id)
  }

  /** Keeps the recording of a step, in place of one the learner made before and has not confirmed. */
  async record({ answer: answerId, bytes, index, kind, seconds, take }: SentRecording): Promise<RecordResult> {
    const refused = (reason: Extract<RecordResult, { kind: 'refused' }>['reason']): RecordResult => ({ kind: 'refused', reason })
    if (!this.speech()) return refused('unavailable')
    if (!isId(answerId) || !isIndex(index) || !isTake(take) || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return refused('invalid')
    if (bytes.length === 0) return refused('empty')
    if (bytes.length > MAX_SAMPLE_BYTES) return refused('too-large')
    if (seconds > MAX_STEP_SECONDS + SECONDS_OF_GRACE) return refused('too-long')
    const type = audioTypeOf(bytes)
    if (!type) return refused('not-audio')

    const answer = await this.answers.answer(answerId)
    if (!answer || answer.state !== 'draft') return refused('closed')
    const found = await this.task(answer.task)
    const recordings = (await this.answers.recordings(answer.id)).filter((recording) => recording.kind === kind)
    if (!found || index >= found.steps.length || index > recordings.length) return refused('invalid')
    const before = recordings.find((recording) => recording.index === index)
    if (before?.take === take) return { id: before.id, kind: 'recorded' }
    if (before?.confirmedAt) return refused('confirmed')

    const file = await this.files.write(bytes, type)
    let id: null | number
    try {
      id = await this.answers.keep({ answer: answer.id, bytes: bytes.length, file, index, kind, seconds: Math.round(seconds), take, type }, before?.take ?? null)
    } catch (error) {
      await this.files.remove(file)
      throw error
    }
    if (id === null) {
      await this.files.remove(file)
      return refused('confirmed')
    }
    if (before?.file) await this.files.remove(before.file)
    this.transcribeSoon()
    return { id, kind: 'recorded' }
  }

  /** The sound of a recording, for the learner it is from; null for everybody else, and once it is gone. */
  async sound(id: unknown): Promise<{ bytes: Buffer; type: AudioType } | null> {
    const recording = isId(id) ? await this.answers.recording(id) : null
    if (!recording?.file || recording.sentAt.getTime() + SOUND_MS < Date.now()) return null
    const bytes = await this.files.read(recording.file)
    return bytes && { bytes, type: recording.type }
  }

  /** Asks the speech service again for a transcript that failed. */
  async transcribeAgain(id: unknown): Promise<void> {
    if (isId(id) && (await this.answers.transcribeAgain(id))) this.transcribeSoon()
  }

  /**
   * Keeps what the learner says they really said. Two windows or a save whose answer got lost never overwrite a text
   * silently: a save names the revision it builds on, and with another one in the database the page learns that text.
   */
  async correct({ base, recording: id, revision, text }: { base: unknown; recording: unknown; revision: unknown; text: unknown }): Promise<CorrectResult> {
    if (!isId(id) || !isTake(revision) || !(base === null || isTake(base)) || typeof text !== 'string' || text.length > MAX_TRANSCRIPT_LENGTH) {
      return { kind: 'not-taken' }
    }
    const stored = await this.answers.correct(id, { base, revision, text: storable(text) })
    if (stored) {
      if (stored.file) await this.files.remove(stored.file)
      return { kind: 'saved' }
    }
    const now = await this.answers.recording(id)
    const answer = now && (await this.answers.answer(now.answer))
    if (!now || now.kind !== 'step' || now.transcription !== 'done' || answer?.state !== 'draft') return { kind: 'closed' }
    return { kind: 'other-copy', revision: now.revision, text: now.text ?? now.heardText ?? '' }
  }

  private async answerView(answer: SpokenAnswer, steps: Step[]): Promise<AnswerView> {
    const recordings = (await this.answers.recordings(answer.id)).filter(({ kind }) => kind === 'step')
    const reached = answer.state === 'draft' ? Math.min(steps.length, recordings.length + 1) : steps.length
    return {
      failure: answer.failure,
      id: answer.id,
      state: answer.state,
      stepCount: steps.length,
      steps: steps.slice(0, reached).map(({ question, stage }, index) => {
        const recording = recordings.find((each) => each.index === index)
        return { index, question, recording: recording ? recordingView(recording) : null, stage }
      }),
    }
  }

  private async task(id: unknown): Promise<Found | null> {
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id) : null
    if (!found || found.task.pool !== practicePool || !isRecordedPart(found.task.part)) return null
    return { ...found, part: found.task.part, steps: stepsOf(found.script) }
  }
}

function recordingView({ confirmedAt, failure, file, heardText, id, revision, seconds, sentAt, text, transcription }: StoredRecording): RecordingView {
  return {
    confirmed: confirmedAt !== null,
    failure: transcription === 'failed' ? failure : null,
    hasSound: file !== null,
    heardText,
    id,
    revision,
    seconds,
    soundUntil: new Date(sentAt.getTime() + SOUND_MS).toISOString(),
    text: text ?? heardText,
    transcription,
  }
}

interface Options {
  files?: VoiceSampleFiles
  payload?: () => Promise<Payload>
  speech?: () => null | SpeechToText
  /** Has the recordings that wait transcribed, without making anybody wait for it. */
  transcribeSoon?: () => void
}

export function speakingPracticeFor(speaker: Speaker, { files, payload = getPayloadClient, speech = sharedSpeech, transcribeSoon }: Options = {}): SpeakingPracticeService {
  return new SpeakingPracticeService(
    speaker,
    speech,
    files ?? speakingFiles(),
    transcribeSoon ?? (() => after(() => transcriptionRunner().work())),
    payload,
  )
}
