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
import { hasFeature } from '@/features/account-features/features'
import { ai as sharedAi, type AiService } from '@/lib/ai'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { speech as sharedSpeech, type SpeechToText } from '@/lib/speech'
import { SpeakingTaskRepository } from '../repository'
import { aloneTasks } from '../../mock/rules'
import { ConversationRepository } from '../conversation/repository'
import { speakingFiles } from './files'
import { saidAgainViews } from './said-again'
import { recordingView } from './recording-view'
import { SpokenAnswerRepository, type SpokenAnswer } from './repository'
import { isGradedPart, isRecordedPart, MAX_STEP_SECONDS, MIN_SPOKEN_WORDS, SOUND_DAYS, SOUND_MS, stepsOf, type GradedPart, type Step } from './steps'

export { SOUND_DAYS, SOUND_MS }
import { transcriptionRunner } from './transcriber'
import { storable } from '../../writing/letter'
import { countWords } from '../../writing/letter'
import { GradingRunner } from '../../writing/runner'
import type { GradingFailure } from '../../writing/states'
import { gradeOf, tooShortVerdict, type SpeakingGrade, type StoredSpeakingVerdict } from './grade'
import { speakingDesk } from './grader'
import { measure } from './measures'
import { speakingProgress, type ProgressEntry, type SpeakingResults } from './progress'
import type { AnswerView, CorrectResult, FeedbackView, GradingOffer, HandInResult, PracticeView, RecordResult, SentRecording } from './types'

type Speaker = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const isIndex = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) < 100
const isTake = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,40}$/.test(value)

/** Far more than anybody says in two minutes. */
const MAX_TRANSCRIPT_LENGTH = 5_000

/** `mock`: the mock exam it is done in (#151); null for practice. */
type Found = ExamTaskWithAnswers & { mock: null | number; part: GradedPart; steps: Step[] }

/** Speaking practice with recordings (#149) for one learner. Everything but the learner may come from a browser, so each method checks it. */
export class SpeakingPracticeService {
  private readonly answers: SpokenAnswerRepository
  private readonly conversations: ConversationRepository
  private readonly exam: ExamService
  private readonly tasks: SpeakingTaskRepository

  constructor(
    private readonly speaker: Speaker,
    private readonly speech: () => null | SpeechToText,
    private readonly files: VoiceSampleFiles,
    private readonly transcribeSoon: () => void,
    private readonly ai: () => AiService,
    private readonly gradeSoon: () => void,
    payload: () => Promise<Payload>,
  ) {
    this.answers = new SpokenAnswerRepository(speaker, payload)
    this.conversations = new ConversationRepository(speaker, payload)
    this.exam = new ExamService(payload)
    this.tasks = new SpeakingTaskRepository(payload)
  }

  /**
   * A task of Teil 1 or 2 with the learner's latest answer; null when there is none for practice. With `mock`, a task of
   * that mock exam to do alone, once its written exam is closed (#151), and its answer there.
   */
  async open(id: unknown, { mock = null }: { mock?: unknown } = {}): Promise<null | PracticeView> {
    const found = await this.task(id, { mock })
    if (!found || !isRecordedPart(found.part)) return null
    const { part, task } = found
    const [latest] = await this.answers.answers(task.id, found.mock)
    const answer = latest ? await this.answerView(latest, found) : null
    // With a speech service the questions come one at a time, so no more is sent than the page has reached.
    const reached = this.speech() === null ? found.steps.length : (answer?.steps.length ?? 0)
    return {
      answer,
      canTranscribe: this.speech() !== null,
      task: {
        id: task.id,
        part,
        photo: part === 'sprechen-2' ? await this.tasks.findPhoto(task.id, { inForm: found.mock !== null }) : null,
        points: task.points,
        // What one could answer is not shown before a mock exam's task is done.
        // With a speech service, a model answer comes only for a step that is answered.
        steps:
          found.mock === null
            ? found.steps.slice(0, reached).map(({ model, question, stage }, index) => ({
                model: this.speech() === null || answer?.steps[index]?.recording ? model : [],
                question,
                stage,
              }))
            : [],
        title: found.title,
        topic: task.topic,
      },
    }
  }

  async begin(id: unknown, { mock = null }: { mock?: unknown } = {}): Promise<void> {
    const found = await this.task(id, { mock })
    if (found && this.speech()) await this.answers.begin(found.task.id, found.mock)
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
    const found = answer && (await this.task(answer.task, { mock: answer.mock, retired: true, withConversations: true }))
    if (!answer || !found) return refused('closed')
    const recordings = (await this.answers.recordings(answer.id)).filter((recording) => recording.kind === kind)
    if (kind === 'step') {
      if (!isRecordedPart(found.part)) return refused('invalid')
      if (answer.state !== 'draft') return refused('closed')
      if (index >= found.steps.length || index > recordings.length) return refused('invalid')
    } else if (kind === 'turn') {
      // The learner's next turn of a conversation with the AI partner (#155), said before it is sent.
      if (found.part !== 'sprechen-3') return refused('invalid')
      const next = await this.conversations.nextLearnerTurn(answer.id)
      if (next === 'closed') return refused('closed')
      if (next !== index) return refused('invalid')
    } else {
      // A better sentence of the grade, said again. It is not graded again.
      const better = this.gradeOf(answer, found)?.better ?? []
      if (better.length === 0) return refused('closed')
      if (index >= better.length) return refused('invalid')
    }
    const before = recordings.find((recording) => recording.index === index)
    if (before?.take === take) return { id: before.id, kind: 'recorded' }
    // In a mock exam a question is answered once, as in the exam (#151).
    if (before && kind === 'step' && answer.mock !== null) return refused('once')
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
  /** Puts a failed recording of the learner back to be written down. Answers whether it did. */
  async transcribeAgain(id: unknown): Promise<boolean> {
    if (!isId(id) || !(await this.answers.transcribeAgain(id))) return false
    this.transcribeSoon()
    return true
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

  /**
   * Asks for feedback, once every transcript is confirmed. With AI the answer waits for its grade, which nobody waits for;
   * without, it is kept with the reason why there is none, and the feedback without AI is there at once.
   */
  async handIn(id: unknown): Promise<HandInResult> {
    const answer = isId(id) ? await this.answers.answer(id) : null
    if (!answer) return { kind: 'closed' }
    if (answer.state !== 'draft') return { kind: 'handed-in' }
    const found = await this.task(answer.task, { mock: answer.mock, retired: true })
    const confirmed = (await this.answers.recordings(answer.id)).filter(({ confirmedAt, kind }) => kind === 'step' && confirmedAt)
    if (!found || confirmed.length < found.steps.length) return { kind: 'not-ready' }

    const words = countWords(confirmed.map(({ text }) => text ?? '').join(' '))
    // Without AI the plain feedback shows, however short; with it, too few words are not sent (fix 1).
    const failure = await this.obstacle()
    const next = failure
      ? { failure, state: 'failed' as const }
      : words < MIN_SPOKEN_WORDS
        ? { state: 'done' as const, verdict: tooShortVerdict }
        : { state: 'waiting' as const }
    if (await this.answers.handIn(answer.id, next)) {
      if (next.state === 'waiting') this.gradeSoon()
      return { kind: 'handed-in' }
    }
    return { kind: (await this.answers.answer(answer.id))?.state === 'draft' ? 'closed' : 'handed-in' }
  }

  /** Asks for the grade of an answer that has none. Only ever because the learner wants it: it may cost money again. */
  async gradeAgain(id: unknown): Promise<void> {
    if (isId(id) && (await this.answers.gradeAgain(id, await this.obstacle()))) this.gradeSoon()
  }

  async offer(): Promise<GradingOffer> {
    if (!hasFeature(this.speaker, 'ai')) return { kind: 'unavailable' }
    const consent = await this.ai().consent(this.speaker)
    if (consent.kind === 'agreed') return { kind: 'agreed', provider: consent.provider }
    return consent.kind === 'not-agreed' ? { kind: 'ask', provider: consent.provider } : { kind: 'unavailable' }
  }

  /** How the learner speaks in each part, for Results: from the answers they asked feedback for. */
  async progress(): Promise<SpeakingResults> {
    // Those of a mock exam are in its result (#151).
    const answers = (await this.answers.answers()).filter(({ handedInAt, mock }) => handedInAt !== null && mock === null)
    const parts = new Map<number, Found | null>()
    const entries: ProgressEntry[] = []
    for (const answer of answers) {
      if (!parts.has(answer.task)) parts.set(answer.task, await this.task(answer.task, { mock: null, retired: true, withConversations: true }))
      const found = parts.get(answer.task)
      if (!found) continue
      // A conversation with the AI partner (#155) has no timed recordings: no speed.
      const recordings = isRecordedPart(found.part) ? (await this.answers.recordings(answer.id)).filter(({ kind }) => kind === 'step') : []
      entries.push({
        day: answer.handedInAt!.toISOString(),
        grade: this.gradeOf(answer, found),
        part: found.part,
        wordsPerMinute: isRecordedPart(found.part) ? measure(recordings.map(({ heard }) => heard?.words ?? [])).wordsPerMinute : null,
      })
    }
    return speakingProgress(entries)
  }

  /** Why an answer would not be graded now, as far as that is known without asking the provider. */
  private async obstacle(): Promise<GradingFailure | null> {
    if (!hasFeature(this.speaker, 'ai')) return 'not-allowed'
    const { kind } = await this.ai().consent(this.speaker)
    return kind === 'agreed' ? null : kind === 'not-agreed' ? 'no-consent' : kind
  }

  private async answerView(answer: SpokenAnswer, found: Found): Promise<AnswerView> {
    const { steps } = found
    const all = await this.answers.recordings(answer.id)
    const recordings = all.filter(({ kind }) => kind === 'step')
    const grade = this.gradeOf(answer, found)
    const reached = answer.state === 'draft' ? Math.min(steps.length, recordings.length + 1) : steps.length
    const feedback: FeedbackView | null =
      answer.state === 'draft'
        ? null
        : {
            checklist: found.part === 'sprechen-1' ? found.task.points : [],
            again: saidAgainViews(grade?.better ?? [], all),
            grade,
            measures: measure(recordings.map(({ heard }) => heard?.words ?? [])),
            steps: steps.map(({ model, question, stage }, index) => ({ model, question, stage, text: recordings.find((each) => each.index === index)?.text ?? '' })),
          }
    return {
      feedback,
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

  private gradeOf(answer: SpokenAnswer, found: Found): null | SpeakingGrade {
    return answer.state === 'done' && answer.verdict ? gradeOf(found.part, answer.verdict as StoredSpeakingVerdict) : null
  }

  /**
   * A task of Teil 1 or 2 for practice; `withConversations`: of Teil 3 too, whose turns can be said (#155). With `mock`,
   * one of that mock exam's that the learner does alone, once its written exam is closed (#151). Null for every other,
   * and for a `mock` that is no id.
   */
  private async task(
    id: unknown,
    { mock, retired = false, withConversations = false }: { mock: unknown; retired?: boolean; withConversations?: boolean },
  ): Promise<Found | null> {
    if (mock !== null && !isId(mock)) return null
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id, { retired }) : null
    const fits = (part: string) => (withConversations ? isGradedPart(part) : isRecordedPart(part))
    if (!found || !fits(found.task.part) || !isGradedPart(found.task.part)) return null
    const isOwn =
      mock === null ? found.task.pool === practicePool : aloneTasks(await this.answers.tasksOfClosedMock(mock)).some((task) => task.id === found.task.id)
    return isOwn ? { ...found, mock, part: found.task.part, steps: stepsOf(found.script) } : null
  }
}

interface Options {
  ai?: () => AiService
  files?: VoiceSampleFiles
  /** Has the answers that wait graded, without making anybody wait for it. */
  gradeSoon?: () => void
  payload?: () => Promise<Payload>
  speech?: () => null | SpeechToText
  /** Has the recordings that wait transcribed, without making anybody wait for it. */
  transcribeSoon?: () => void
}

export function speakingPracticeFor(
  speaker: Speaker,
  { ai = sharedAi, files, gradeSoon, payload = getPayloadClient, speech = sharedSpeech, transcribeSoon }: Options = {},
): SpeakingPracticeService {
  return new SpeakingPracticeService(
    speaker,
    speech,
    files ?? speakingFiles(),
    transcribeSoon ?? (() => after(() => transcriptionRunner().work())),
    ai,
    gradeSoon ?? (() => after(() => new GradingRunner({ ai: ai(), desk: speakingDesk, payload }).work())),
    payload,
  )
}
