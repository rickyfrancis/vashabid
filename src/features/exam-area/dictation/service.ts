import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { ExamAudioRepository } from '../listening/audio-repository'
import { listeningServiceFor, type ListeningService } from '../listening/service'
import { dictationParts } from '../listening/types'
import { checkDictation, MAX_GIVEN_LENGTH } from './check'
import type { CheckedSentence, DictationTask, DictationView } from './types'

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const isPlace = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

/**
 * Dictation (#146): the sentences of a listening task with a number, time, date, price or name, each with its clip. Only
 * of practice tasks of Hören 1 and 2 that the learner has checked, so the sentences are known; never of a practice exam.
 * A sentence comes to the page only with its check.
 */
export class DictationService {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload>,
    private readonly listening: ListeningService,
    private readonly audio: ExamAudioRepository,
  ) {}

  async tasks(now: Date): Promise<DictationTask[]> {
    const listed = (await this.listening.items.overview(now)).tasks.filter(
      ({ part, timesDone }) => timesDone > 0 && dictationParts.some((each) => each === part),
    )
    const found = await Promise.all(
      listed.map(async ({ id, part, topic }) => {
        const audio = await this.audio.of(id)
        if (!audio || audio.sentences.length === 0) return []
        const last = await this.lastChecks(id)
        return [{ id, part: part as DictationTask['part'], right: [...last.values()].filter(({ isRight }) => isRight).length, sentences: audio.sentences.length, topic }]
      }),
    )
    return found.flat()
  }

  async task(id: unknown, now: Date): Promise<DictationView | null> {
    const found = await this.find(id, now)
    if (!found) return null
    const last = await this.lastChecks(found.task.id)
    return {
      id: found.task.id,
      part: found.task.part,
      sentences: found.sentences.map(({ seconds, text }, index) => {
        const kept = last.get(index)
        return { checked: kept ? { ...checkDictation(text, kept.given), given: kept.given, sentence: text } : null, index, seconds }
      }),
      topic: found.task.topic,
    }
  }

  async clip(id: unknown, sentence: unknown, now: Date): Promise<Buffer | null> {
    const found = isPlace(sentence) ? await this.find(id, now) : null
    const clip = found?.sentences[sentence as number]
    return clip ? this.audio.sound(clip.file) : null
  }

  /** Checks what the learner wrote, and keeps it. */
  async check(id: unknown, sentence: unknown, given: unknown, now: Date): Promise<CheckedSentence | null> {
    if (!isPlace(sentence) || typeof given !== 'string' || given.length > MAX_GIVEN_LENGTH) return null
    const found = await this.find(id, now)
    const text = found?.sentences[sentence]?.text
    if (!found || text === undefined) return null
    const checked = checkDictation(text, given)
    await (await this.payload()).create({
      collection: 'exam-dictations',
      data: { given, isRight: checked.isRight, learner: Number(this.learner.id), sentence, task: found.task.id },
      overrideAccess: true,
    })
    return { ...checked, given, sentence: text }
  }

  /** A task of the list, with its sentences. */
  private async find(id: unknown, now: Date) {
    if (!isId(id)) return null
    const task = (await this.tasks(now)).find((each) => each.id === id)
    const audio = task && (await this.audio.of(task.id))
    return task && audio ? { sentences: audio.sentences, task } : null
  }

  /** What was written for each sentence the last time. */
  private async lastChecks(task: number): Promise<Map<number, { given: string; isRight: boolean }>> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-dictations',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { given: true, isRight: true, sentence: true },
      // In the order they were written.
      sort: 'id',
      where: { and: [{ learner: { equals: this.learner.id } }, { task: { equals: task } }] },
    })
    return new Map(docs.map(({ given, isRight, sentence }) => [sentence, { given: given ?? '', isRight: isRight ?? false }]))
  }
}

export function dictationServiceFor(learner: ActingLearner, payload: () => Promise<Payload> = getPayloadClient): DictationService {
  return new DictationService(learner, payload, listeningServiceFor(learner, payload), new ExamAudioRepository(payload))
}
