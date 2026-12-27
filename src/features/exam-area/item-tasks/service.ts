import 'server-only'

import type { Payload } from 'payload'

import { practicePool, type ExamPart } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskView } from '@/features/exam/types'
import type { ActingLearner } from '@/features/learning/repository'
import { siteDay, type Day } from '../days'
import { inPractiseOrder, type Practised } from '../speaking/order'
import { againOn, firstTry, partToPractise, type FinishedAttempt, type FirstTry } from './progress'
import type { Rehearsal } from '../rehearsal'
import { ItemTaskRepository, PayloadItemAttempts, RehearsedItemAttempts, type StoredItemAttempt } from './repository'
import { attemptModes, cleanChanges, deadlineFor, endedByTime, finishedByLearner, graded, isOver, msLeft, type AnswerableTask, type AttemptMode } from './rules'
import type { AttemptView, ItemTaskView, ListedItemTask, SavedAnswers } from './types'

/** The length in seconds of each task's recording, by task. */
export interface Recordings {
  lengths(): Promise<ReadonlyMap<number, number>>
}

export interface SuggestedTask {
  id: number
  part: ExamPart
}

export interface ItemTaskOverview {
  /** Tasks with items that were wrong and are to be done again now, with how many. */
  again: (ListedItemTask & { items: number })[]
  /** The tasks finished today. */
  doneToday: number[]
  /** For each part, what was right in tasks the learner had never seen before. */
  firstTry: Partial<Record<ExamPart, FirstTry>>
  /** The attempts that are begun and not finished, with how many of their items are answered. */
  open: { answered: number; attempt: number; part: ExamPart; total: number }[]
  /** Every task for practice: what is begun first, then those never seen; `timesDone` is on how many days. */
  tasks: Practised<ListedItemTask>[]
}

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31

const answerable = ({ items, part, statements, texts }: ExamTaskView): AnswerableTask => ({ items, part, targets: part === 'hoeren-4' ? statements.length : texts.length })

/**
 * Exam tasks with exam items on the screen (#139), for the given parts of the exam. A task is only shown in an attempt,
 * and its right answers and explanations only in a finished one. Everything the browser sends is checked here.
 */
export class ItemTaskService {
  constructor(
    private readonly parts: readonly ExamPart[],
    private readonly exam: ExamService,
    private readonly tasks: ItemTaskRepository,
    private readonly attempts: PayloadItemAttempts,
    /** Hören: only tasks with a recording are offered, and its length times them under exam conditions. */
    private readonly recordings?: Recordings,
    /** Told when an attempt is handed in, with its task (#170): the plan of the day ticks it. It must not fail. */
    private readonly onFinished?: (task: number, now: Date) => Promise<void>,
  ) {}

  /** The tasks of these parts that can be offered. */
  private async offeredTasks() {
    const [tasks, lengths] = await Promise.all([this.tasks.findAll(this.parts), this.recordings?.lengths()])
    return lengths ? tasks.filter(({ id }) => lengths.has(id)) : tasks
  }

  async overview(now: Date): Promise<ItemTaskOverview> {
    const [tasks, attempts] = await Promise.all([this.offeredTasks(), this.attemptsAt(now)])
    const seen = attempts.flatMap(({ startedAt, task }) => (task === null ? [] : [{ day: siteDay(startedAt), task }]))
    const finished = attempts.flatMap(finishedAttempt)
    const isOpen = (task: number) => attempts.some((attempt) => attempt.task === task && attempt.finishedAt === null)
    const offered = inPractiseOrder(tasks.map(({ id, part, topic }) => ({ id, part, topic })), seen)
      .map((task) => ({ ...task, timesDone: new Set(finished.filter((attempt) => attempt.task === task.id).map(({ day }) => day)).size }))
      .sort((a, b) => Number(isOpen(b.id)) - Number(isOpen(a.id)))
    return {
      again: tasks.flatMap(({ size, ...task }) => {
        const items = isOpen(task.id) ? 0 : dueItems(finished, task.id, size, siteDay(now)).length
        return items > 0 ? [{ ...task, items }] : []
      }),
      doneToday: tasks.map(({ id }) => id).filter((id) => finished.some(({ day, task }) => task === id && day === siteDay(now))),
      firstTry: Object.fromEntries(this.parts.map((part) => [part, firstTry(finished, part)])),
      open: attempts.flatMap(({ answers, asked, finishedAt, id, part, task }) =>
        finishedAt === null && tasks.some((each) => each.id === task) ? [{ answered: Object.values(answers).filter((given) => given !== null && given !== '').length, attempt: id, part, total: asked.length }] : [],
      ),
      tasks: offered,
    }
  }

  /**
   * A task of the part that needs practice most: one that is begun, else one with something due again, else one never
   * seen; null without tasks. `kept`, the one of the day's plan, stays while it is there, unless only others are begun;
   * once it was done today, it stays even then.
   */
  async suggestion(now: Date, kept: null | SuggestedTask = null): Promise<null | SuggestedTask> {
    const { again, doneToday, firstTry: first, open, tasks: all } = await this.overview(now)
    const begun = all.slice(0, open.length)
    const tasks = begun.length > 0 ? begun : all
    if (kept && (tasks.some(({ id }) => id === kept.id) || doneToday.includes(kept.id))) return kept
    const offered = begun.length > 0 ? begun : [...again, ...tasks]
    const part = partToPractise(
      this.parts.flatMap((key) => {
        const ofPart = tasks.filter((task) => task.part === key)
        const result = first[key]
        return ofPart.length > 0 && result
          ? [{ firstTry: result, hasNew: again.some((task) => task.part === key) || ofPart.some(({ timesDone }) => timesDone === 0), part: key }]
          : []
      }),
    )
    const task = offered.find((each) => each.part === part)
    return task ? { id: task.id, part: task.part } : null
  }

  /** A task to begin, without what is in it; null when there is none for practice. */
  async task(id: unknown, now: Date): Promise<ItemTaskView | null> {
    const task = await this.findTask(id)
    if (!task) return null
    const attempts = (await this.attemptsAt(now)).filter((attempt) => attempt.task === task.id)
    return {
      again: dueItems(attempts.flatMap(finishedAttempt), task.id, task.items.length, siteDay(now)).length,
      id: task.id,
      open: attempts.find(({ answers, finishedAt, mode }) => finishedAt === null && (mode === 'exam' || Object.keys(answers).length > 0))?.id ?? null,
      part: task.part,
      timesDone: finishedOf(attempts, task.id).length,
      topic: task.topic,
    }
  }

  /**
   * The id of the attempt that begins, or of the open one at this task, which only begins anew while it is practice
   * without an answer; null when there is no such task. `again` is practice with only the items that were wrong and whose day has come; null when there is none.
   */
  async begin(id: unknown, how: unknown, now: Date): Promise<null | number> {
    if (how !== 'again' && !attemptModes.includes(how as AttemptMode)) return null
    const task = await this.findTask(id)
    if (!task) return null
    const attempts = await this.attemptsAt(now)
    const all = task.items.map((_, index) => index)
    const due = how === 'again' ? dueItems(attempts.flatMap(finishedAttempt), task.id, all.length, siteDay(now)) : all
    const asked = all.filter((index) => due.includes(index))
    if (asked.length === 0) return attempts.find((attempt) => attempt.task === task.id && attempt.finishedAt === null)?.id ?? null
    return this.attempts.begin({
      asked,
      deadline: how === 'exam' ? deadlineFor(task.part, now, (await this.recordings?.lengths())?.get(task.id)) : null,
      mode: how === 'exam' ? 'exam' : 'practice',
      now,
      part: task.part,
      task: task.id,
    })
  }

  /** An attempt of the learner, to go on with or with what was right; null when there is none. */
  async attempt(id: unknown, now: Date): Promise<AttemptView | null> {
    const stored = await this.findAttempt(id, now)
    if (!stored?.task) return null
    // Right answers are only read for a finished attempt.
    if (stored.finishedAt === null) {
      const task = await this.findTask(stored.task)
      return task && { ...baseOf(stored, task), kind: 'open', msLeft: stored.deadline && msLeft(stored.deadline, now) }
    }
    const found = await this.exam.getTaskWithAnswers(stored.task)
    if (!found || !this.isOffered(found.task)) return null
    const isRight = graded(stored.asked, found.answers, stored.answers)
    const topics = await this.tasks.findGrammarTopics([...new Set(found.grammarTopics.flatMap((key) => key ?? []))])
    const checked = Object.fromEntries(
      stored.asked.flatMap((index) =>
        found.task.items[index]
          ? [[index, {
              explanation: found.explanations[index],
              given: stored.answers[index] ?? null,
              isRight: isRight[index],
              right: found.answers[index],
              topic: topics.get(found.grammarTopics[index] ?? '') ?? null,
            }]]
          : [],
      ),
    )
    return { ...baseOf(stored, found.task), checked, kind: 'finished', timeUp: endedByTime(stored.deadline, stored.finishedAt) }
  }

  /** Keeps answers as they are given. With none it tells what is kept and how much time is left. */
  async save(id: unknown, changes: unknown, now: Date): Promise<SavedAnswers> {
    const stored = await this.findAttempt(id, now)
    const task = stored && (await this.findTask(stored.task))
    if (!stored || !task) return { kind: 'gone' }
    const saved = await this.attempts.save(stored.id, cleanChanges(changes, answerable(task), stored.asked), now)
    if (!saved) return { kind: 'finished' }
    const { answeredAt, answers, deadline } = saved
    return { answeredAt, answers, kind: 'open', msLeft: deadline && msLeft(deadline, now), now: now.getTime() }
  }

  /** Hands an attempt in, with the last answers if they are in time. False when there is none. */
  async finish(id: unknown, changes: unknown, now: Date): Promise<boolean> {
    const stored = isId(id) ? await this.attempts.find(id) : null
    if (stored === null || !(await this.handIn(stored, changes, now))) return false
    // Only this, the learner's own hand-in, finishes a task for whoever listens (#170): not the end of the time, which
    // also hands in what somebody only began.
    if (stored.finishedAt === null && this.onFinished) {
      const after = await this.attempts.find(stored.id)
      if (after?.task && after.finishedAt && finishedByLearner(after.answers, after.deadline, after.finishedAt)) await this.onFinished(after.task, now)
    }
    return true
  }

  private async handIn(stored: StoredItemAttempt, changes: unknown, now: Date): Promise<boolean> {
    if (stored.finishedAt !== null) return true
    const found = stored.task === null ? null : await this.exam.getTaskWithAnswers(stored.task)
    if (!found || !this.isOffered(found.task)) return false
    const clean = cleanChanges(changes, answerable(found.task), stored.asked)
    await this.attempts.finish(stored.id, clean, (answers) => graded(stored.asked, found.answers, answers), now)
    return true
  }

  /** Hands in every attempt whose time ran out, as any look at the attempts does. */
  async handInOverdue(now: Date): Promise<void> {
    await this.attemptsAt(now)
  }

  /** Every attempt of the learner. One whose time ran out while nobody looked is handed in first. */
  private async attemptsAt(now: Date): Promise<StoredItemAttempt[]> {
    const attempts = await this.attempts.findAll()
    const over = attempts.filter((attempt) => attempt.finishedAt === null && isOver(attempt.deadline, now))
    if (over.length === 0) return attempts
    for (const attempt of over) await this.handIn(attempt, {}, now)
    return this.attempts.findAll()
  }

  private async findAttempt(id: unknown, now: Date): Promise<null | StoredItemAttempt> {
    if (!isId(id)) return null
    const stored = await this.attempts.find(id)
    if (stored?.finishedAt !== null || !isOver(stored.deadline, now)) return stored
    await this.handIn(stored, {}, now)
    return this.attempts.find(id)
  }

  private async findTask(id: unknown): Promise<ExamTaskView | null> {
    const task = isId(id) ? await this.exam.getTask(id) : null
    if (!task || !this.isOffered(task)) return null
    return !this.recordings || (await this.recordings.lengths()).has(task.id) ? task : null
  }

  /** The attempt as it is stored: for what only a part knows about, such as when its recording was played. */
  stored(id: unknown): Promise<null | StoredItemAttempt> {
    return isId(id) ? this.attempts.find(id) : Promise.resolve(null)
  }

  /** Hören: the recording of an open attempt has begun to play. */
  async markPlayed(id: unknown, now: Date): Promise<void> {
    if (isId(id)) await this.attempts.markPlayed(id, now)
  }

  /** Nobody sees a task of a practice exam before that exam. */
  private isOffered({ part, pool }: ExamTaskView): boolean {
    return pool === practicePool && this.parts.includes(part)
  }
}

const finishedOf = (attempts: readonly StoredItemAttempt[], task: number) => attempts.filter((attempt) => attempt.task === task && attempt.finishedAt !== null)

const finishedAttempt = ({ finishedAt, number, part, results, task }: StoredItemAttempt): FinishedAttempt[] =>
  finishedAt && results ? [{ day: siteDay(finishedAt), number, part, results, task }] : []

/** The items of a task, which has `size` of them, that were wrong and whose day to come back is here. */
const dueItems = (attempts: readonly FinishedAttempt[], task: number, size: number, today: Day): number[] =>
  Object.entries(againOn(attempts.filter((attempt) => attempt.task === task))).flatMap(([item, from]) => (from <= today && Number(item) < size ? [Number(item)] : []))

const baseOf = ({ answeredAt, answers, asked, id, mode, number, playedAt }: StoredItemAttempt, task: ExamTaskView) => ({
  answeredAt,
  answers,
  id,
  isWhole: asked.length === task.items.length,
  items: asked.flatMap((index) => (task.items[index] ? [{ ...task.items[index], index, number: index + 1 }] : [])),
  mode,
  played: playedAt !== null,
  repetition: number > 1,
  task,
})

/** With a `rehearsal`, hand-ins are only worked out into it, for a page that must not write (#221). */
export const itemTaskServiceFor = (learner: ActingLearner, parts: readonly ExamPart[], payload?: () => Promise<Payload>, recordings?: Recordings, onFinished?: (task: number, now: Date) => Promise<void>, rehearsal?: Rehearsal): ItemTaskService =>
  new ItemTaskService(parts, new ExamService(payload), new ItemTaskRepository(payload), rehearsal ? new RehearsedItemAttempts(rehearsal, learner, payload) : new PayloadItemAttempts(learner, payload), recordings, onFinished)
