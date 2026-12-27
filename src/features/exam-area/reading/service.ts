import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { WordService } from '@/features/words/service'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { tickWhenFinished } from '../auto-tick.server'
import { itemTaskServiceFor, type ItemTaskService } from '../item-tasks/service'
import type { Rehearsal } from '../rehearsal'
import { provingPassages } from './proving-passages'
import { textPieces } from './text-pieces'
import { wordsOfTexts } from './text-words'
import { isReadingPart, readingParts, type ReadingAttemptView, type ReadingResult, type TappedWord } from './types'

const MEANINGS_SHOWN = 3

/** *Lesen* on the screen (#139): the attempts of `items`, with their texts made ready to read. */
export class ReadingService {
  constructor(
    readonly items: ItemTaskService,
    private readonly payload: () => Promise<Payload>,
  ) {}

  async attempt(id: unknown, now: Date): Promise<null | ReadingAttemptView> {
    const attempt = await this.items.attempt(id, now)
    if (!attempt || !isReadingPart(attempt.task.part)) return null
    const { answeredAt, answers, isWhole, items, mode, repetition, task } = attempt
    const part = attempt.task.part
    const bodies = task.texts.map(({ body }) => body)
    // Help is for practice only.
    const words = mode === 'practice' ? await wordsOfTexts(bodies, this.payload) : []
    // In a letter with gaps the sentence around the gap is the proof.
    const passages =
      attempt.kind === 'finished' && part !== 'lesen-5'
        ? items.flatMap(({ index, number }) => provingPassages(attempt.checked[index].explanation, bodies).map((span) => ({ ...span, item: number })))
        : []
    const view = {
      answeredAt,
      answers,
      id: attempt.id,
      isWhole,
      items,
      mode,
      part,
      repetition,
      situation: task.situation,
      task: task.id,
      texts: task.texts.map(({ body, heading }, index) => ({
        heading,
        pieces: textPieces(body, { passages: passages.filter(({ text }) => text === index), words: words[index] }),
      })),
    }
    return attempt.kind === 'finished'
      ? { ...view, checked: attempt.checked, kind: 'finished', timeUp: attempt.timeUp }
      : { ...view, kind: 'open', msLeft: attempt.msLeft }
  }

  /** An attempt with what comes after it: the next task of its part, once it is finished. */
  async result(id: unknown, now: Date): Promise<null | ReadingResult> {
    const attempt = await this.attempt(id, now)
    if (!attempt) return null
    const tasks = attempt.kind === 'finished' ? (await this.items.overview(now)).tasks : []
    return { attempt, nextTaskId: tasks.find((task) => task.part === attempt.part && task.id !== attempt.task)?.id ?? null }
  }

  /** The first meanings of a word that has a page; null for any other. */
  async wordMeaning(slug: unknown): Promise<null | TappedWord> {
    if (typeof slug !== 'string' || slug === '') return null
    const { docs } = await (await this.payload()).find({
      collection: 'words',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { and: [{ slug: { equals: slug } }, { lifecycleStatus: { equals: 'active' } }, { _status: { equals: 'published' } }] },
    })
    const word = docs[0] && new WordService().toRelatedWord(docs[0])
    if (!word) return null
    const meanings = (docs[0].english?.meanings ?? []).map(({ meaning }) => meaning.trim()).filter(Boolean)
    const { article, headword, support } = word
    return { article, headword, slug: word.slug, support: { bangla: support.bangla, english: meanings.slice(0, MEANINGS_SHOWN).join(', ') || null } }
  }
}

/** With a `rehearsal`, hand-ins are only worked out into it, for a page that must not write (#221). */
export const readingServiceFor = (learner: ActingLearner, payload: () => Promise<Payload> = getPayloadClient, rehearsal?: Rehearsal): ReadingService =>
  new ReadingService(itemTaskServiceFor(learner, readingParts, payload, undefined, tickWhenFinished(learner, 'lesen', 'reading'), rehearsal), payload)
