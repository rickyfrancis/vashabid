import 'server-only'

import type { Payload } from 'payload'

import { ExamService } from '@/features/exam/service'
import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { listeningTime } from '../item-tasks/rules'
import { tickWhenFinished } from '../auto-tick.server'
import { itemTaskServiceFor, type ItemTaskService } from '../item-tasks/service'
import type { Rehearsal } from '../rehearsal'
import { provingPassages } from '../reading/proving-passages'
import { textPieces } from '../reading/text-pieces'
import { ExamAudioRepository } from './audio-repository'
import { dictationParts, isListeningPart, listeningParts, type ListeningAttemptView, type ListeningResult } from './types'

/**
 * *Hören* on the screen (#146): the attempts of `items` at tasks that have a recording, with the recording itself. Under
 * exam conditions it plays once. The transcript comes only with the result.
 */
export class ListeningService {
  constructor(
    readonly items: ItemTaskService,
    private readonly exam: ExamService,
    private readonly audio: ExamAudioRepository,
  ) {}

  async attempt(id: unknown, now: Date): Promise<null | ListeningAttemptView> {
    const attempt = await this.items.attempt(id, now)
    if (!attempt || !isListeningPart(attempt.task.part)) return null
    const audio = await this.audio.of(attempt.task.id)
    // Without its audio an attempt can't go on, but what was done stays.
    if (!audio && attempt.kind === 'open') return null
    const { answeredAt, answers, isWhole, mode, played, repetition, task } = attempt
    const part = attempt.task.part
    // Hören 4 asks about people: on paper they are numbered, the statements beside them.
    const items = attempt.items.map((item) => (item.prompt ? item : { ...item, prompt: `Person ${item.number}` }))
    const base = {
      answeredAt,
      answers,
      example: part === 'hoeren-4' && task.exampleAnswer ? { statement: task.exampleAnswer } : null,
      id: attempt.id,
      isWhole,
      items,
      mode,
      part,
      played,
      repetition,
      situation: task.situation,
      statements: task.statements,
      task: task.id,
    }
    if (attempt.kind === 'open') {
      const { seconds } = audio!.recording
      const { answeringMs, readingMs, recordingMs } = listeningTime(part, seconds)
      const elapsed = attempt.msLeft === null ? null : readingMs + recordingMs + answeringMs - attempt.msLeft
      return { ...base, kind: 'open', msLeft: attempt.msLeft, readingMsLeft: elapsed === null ? null : Math.max(0, readingMs - elapsed), recording: { seconds } }
    }
    // Only a finished attempt reads the transcript.
    const found = await this.exam.getTaskWithAnswers(task.id, { retired: true })
    const turns = found?.transcript?.turns ?? []
    const texts = turns.map(({ text }) => text)
    const passages = items.flatMap(({ index, number }) => provingPassages(attempt.checked[index].explanation, texts).map((span) => ({ ...span, item: number })))
    return {
      ...base,
      checked: attempt.checked,
      dictation: dictationParts.some((each) => each === part) && (audio?.sentences.length ?? 0) > 0,
      kind: 'finished',
      recording: audio && { seconds: audio.recording.seconds },
      timeUp: attempt.timeUp,
      transcript: {
        place: found?.transcript?.place ?? null,
        turns: turns.map(({ speaker, text }, index) => ({
          pieces: textPieces(text, { passages: passages.filter((passage) => passage.text === index) }),
          speaker: found?.transcript?.speakers.find(({ key }) => key === speaker)?.name ?? speaker,
        })),
      },
    }
  }

  /** The length of a task's recording, for the time under exam conditions; null without one. */
  async recordingSeconds(task: number): Promise<null | number> {
    return (await this.audio.lengths()).get(task) ?? null
  }

  /** An attempt with the next task of its part, once it is finished. */
  async result(id: unknown, now: Date): Promise<null | ListeningResult> {
    const attempt = await this.attempt(id, now)
    if (!attempt) return null
    const tasks = attempt.kind === 'finished' ? (await this.items.overview(now)).tasks : []
    return { attempt, nextTaskId: tasks.find((task) => task.part === attempt.part && task.id !== attempt.task)?.id ?? null }
  }

  /** The recording has begun to play. */
  async played(id: unknown, now: Date): Promise<void> {
    const attempt = await this.items.attempt(id, now)
    if (attempt?.kind === 'open' && isListeningPart(attempt.task.part)) await this.items.markPlayed(attempt.id, now)
  }

  /** The sound of an attempt's recording: not under exam conditions once it has played, until the end. */
  async recording(id: unknown, now: Date): Promise<Buffer | null> {
    const attempt = await this.items.attempt(id, now)
    if (!attempt || !isListeningPart(attempt.task.part)) return null
    if (attempt.kind === 'open' && attempt.mode === 'exam' && attempt.played) return null
    const audio = await this.audio.of(attempt.task.id)
    return audio && this.audio.sound(audio.recording.file)
  }
}

/** With a `rehearsal`, hand-ins are only worked out into it, for a page that must not write (#221). */
export function listeningServiceFor(
  learner: ActingLearner,
  payload: () => Promise<Payload> = getPayloadClient,
  audio: ExamAudioRepository = new ExamAudioRepository(payload),
  rehearsal?: Rehearsal,
): ListeningService {
  return new ListeningService(itemTaskServiceFor(learner, listeningParts, payload, audio, tickWhenFinished(learner, 'hoeren', 'listening'), rehearsal), new ExamService(payload), audio)
}
