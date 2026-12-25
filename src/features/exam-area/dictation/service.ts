import 'server-only'

import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { sha256 } from '@/lib/exam-audio/manifest'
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
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  async tasks(now: Date): Promise<DictationTask[]> {
    const listed = (await this.listening.items.overview(now)).tasks.filter(
      ({ part, timesDone }) => timesDone > 0 && dictationParts.some((each) => each === part),
    )
    const found = await Promise.all(
      listed.map(async ({ id, part, topic }) => {
        const audio = await this.audio.of(id)
        if (!audio || audio.sentences.length === 0) return []
        const last = await this.lastChecks(id, audio.sentences)
        return [{ id, part: part as DictationTask['part'], right: [...last.values()].filter(({ isRight }) => isRight).length, sentences: audio.sentences.length, topic }]
      }),
    )
    return found.flat()
  }

  async task(id: unknown, now: Date): Promise<DictationView | null> {
    const found = await this.find(id, now)
    if (!found) return null
    const last = await this.lastChecks(found.task.id, found.sentences)
    return {
      id: found.task.id,
      part: found.task.part,
      sentences: found.sentences.map(({ place, seconds }, index) => ({ checked: last.get(place) ?? null, index: place, number: index + 1, seconds })),
      topic: found.task.topic,
    }
  }

  async clip(id: unknown, sentence: unknown, now: Date): Promise<Buffer | null> {
    const found = isPlace(sentence) ? await this.find(id, now) : null
    const clip = found?.sentences.find(({ place }) => place === sentence)
    return clip ? this.audio.sound(clip.file) : null
  }

  /** Checks what the learner wrote, and keeps it. */
  async check(id: unknown, sentence: unknown, given: unknown, now: Date): Promise<CheckedSentence | null> {
    if (!isPlace(sentence) || typeof given !== 'string' || given.length > MAX_GIVEN_LENGTH) return null
    const found = await this.find(id, now)
    const text = found?.sentences.find(({ place }) => place === sentence)?.text
    if (!found || text === undefined) return null
    const checked = checkDictation(text, given)
    await (await this.payload()).create({
      collection: 'exam-dictations',
      data: { exam: this.exam, given, isRight: checked.isRight, learner: Number(this.learner.id), sentence, sentenceHash: sha256(text), task: found.task.id },
      overrideAccess: true,
    })
    return { ...checked, given, sentence: text }
  }

  /** A task of the list, with its sentences: only this one is looked at. */
  private async find(id: unknown, now: Date) {
    if (!isId(id)) return null
    const task = (await this.listening.items.overview(now)).tasks.find(
      (each) => each.id === id && each.timesDone > 0 && dictationParts.some((part) => part === each.part),
    )
    const audio = task && (await this.audio.of(task.id))
    if (!task || !audio || audio.sentences.length === 0) return null
    return { sentences: audio.sentences, task: { id: task.id, part: task.part as DictationTask['part'], topic: task.topic } }
  }

  /**
   * What was written for each sentence the last time, by its place, checked as the check is today: only while the sentence
   * there is the same. The list and the page both count these, so they agree also on what was kept under an older check
   * (#166); the kept `isRight` is not read.
   */
  private async lastChecks(task: number, sentences: readonly { place: number; text: string }[]): Promise<Map<number, CheckedSentence>> {
    const texts = new Map(sentences.map(({ place, text }) => [place, { hash: sha256(text), text }]))
    const { docs } = await (await this.payload()).find({
      collection: 'exam-dictations',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { given: true, sentence: true, sentenceHash: true },
      // In the order they were written.
      sort: 'id',
      where: { and: [{ exam: { equals: this.exam } }, { learner: { equals: this.learner.id } }, { task: { equals: task } }] },
    })
    const last = new Map<number, string>()
    for (const { given, sentence, sentenceHash } of docs) if (texts.get(sentence)?.hash === sentenceHash) last.set(sentence, given ?? '')
    return new Map([...last].map(([place, given]) => {
      const { text } = texts.get(place)!
      return [place, { ...checkDictation(text, given), given, sentence: text }]
    }))
  }
}

export function dictationServiceFor(learner: ActingLearner, payload: () => Promise<Payload> = getPayloadClient): DictationService {
  // One reading of the audio for the request, shared with the listening tasks.
  const audio = new ExamAudioRepository(payload)
  return new DictationService(learner, payload, listeningServiceFor(learner, payload, audio), audio)
}
