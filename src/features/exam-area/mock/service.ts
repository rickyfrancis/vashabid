import 'server-only'

import type { Payload } from 'payload'

import type { SessionUser } from '@/features/auth/types'
import { levelAreaPoints, sprechenCriteria, sprechenPoints, type schreibenCriteria, type SprechenPoints } from '@/features/exam/scoring'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskView, ExamTaskWithAnswers } from '@/features/exam/types'
import type { AiService } from '@/lib/ai'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { acceptedAnswers, graded, isOver, msLeft, type Changes, type GivenAnswers, type ItemResults } from '../item-tasks/rules'
import type { SavedAnswers } from '../item-tasks/types'
import { ExamAudioRepository } from '../listening/audio-repository'
import { textPieces } from '../reading/text-pieces'
import { paperResult } from '../results/paper'
import { gradeOf } from '../writing/grade'
import { emptyPlan } from '../writing/letter'
import { SubmissionRepository, type Submission } from '../writing/repository'
import { toLetterView, writingServiceFor, type WritingService } from '../writing/service'
import type { HandInResult, SaveResult, WritingView } from '../writing/types'
import { mockClock } from './clock.server'
import type { PrintForm, PrintLetter, PrintTask } from './printables'
import { proofOf } from './proof'
import { isSpeakingPart } from '../speaking/run'
import { SpeakingTaskRepository } from '../speaking/repository'
import { toSpeakingView } from '../speaking/service'
import type { SpeakingTaskView } from '../speaking/types'
import { gradeOf as spokenGradeOf, type StoredSpeakingVerdict } from '../speaking/practice/grade'
import { SpokenAnswerRepository } from '../speaking/practice/repository'
import { PayloadMocks, type SectionEnd, type StoredMock } from './repository'
import { aloneTasks, alonePoints, cleanMockChanges, hoerenRun, isWholeForm, mockSections, nextSection, numberedItems, sectionMs, sectionOf, type MockSection, type NumberedItem } from './rules'
import type { MockFormListing, MockItem, MockLetterTask, MockListed, MockResultView, MockSheet, MockSectionView, MockTask, MockView, SchreibenScore, SprechenAlone, Unavailable } from './types'

type Learner = Pick<SessionUser, 'accountStatus' | 'features' | 'id'> | { features: SessionUser['features']; id: number }

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const isSection = (value: unknown): value is MockSection => mockSections.includes(value as MockSection)

/** How the clock runs: `factor` shortens it, `shortForms` lets forms that lack parts be taken. Both only for tests. */
export interface MockClock {
  factor: number
  shortForms: boolean
}

const targetsOf = ({ part, statements, texts }: ExamTaskView) => (part === 'hoeren-4' ? statements.length : texts.length)
const toLetterTask = ({ id, points, situation, topic }: ExamTaskView): MockLetterTask => ({ id, points, situation: situation ?? '', topic })

/** A form as a mock needs it: its tasks in exam order, without answers. */
interface MockForm {
  isWhole: boolean
  number: number
  tasks: ExamTaskView[]
  title: string
}

/**
 * Mock exams (#151) for one learner: an exam form taken as on the day. The written exam runs through Hören, Lesen and
 * Schreiben, each with a clock the server holds; a section ends when its time is up, also when nobody looks, and the next
 * one begins then. Nothing that tells an answer leaves before the written exam is closed. Everything but the learner may
 * come from a browser, so each method checks it.
 */
export class MockService {
  constructor(
    private readonly learner: Learner,
    private readonly exam: ExamService,
    private readonly mocks: PayloadMocks,
    private readonly audio: ExamAudioRepository,
    private readonly writing: WritingService,
    private readonly letters: SubmissionRepository,
    private readonly clock: MockClock,
    private readonly speakingTasks: SpeakingTaskRepository,
    private readonly spoken: SpokenAnswerRepository,
  ) {}

  /** The forms, each with whether it can be taken, and the mock that is open. */
  async forms(now = new Date()): Promise<{ forms: MockFormListing[]; open: null | number }> {
    const [listed, mocks] = await Promise.all([this.exam.listForms(), this.catchUpAll(now)])
    const forms = await Promise.all(
      listed.map(async ({ number, title }) => {
        const found = await this.form(number)
        const done = mocks.filter((mock) => mock.finishedAt !== null && mock.formNumber === number).length
        return { done, number, status: 'kind' in found ? found.kind : ('available' as const), title }
      }),
    )
    return { forms, open: mocks.find((mock) => mock.finishedAt === null)?.id ?? null }
  }

  /** Begins a mock of a form, or names the one that is open. */
  async begin(number: unknown, now: Date): Promise<{ kind: 'begun' | 'open'; mock: number } | { kind: 'unavailable'; why: Unavailable | 'unknown' }> {
    if (!isId(number)) return { kind: 'unavailable', why: 'unknown' }
    const open = (await this.catchUpAll(now)).find((mock) => mock.finishedAt === null)
    if (open) return { kind: 'open', mock: open.id }
    const found = await this.form(number)
    if ('kind' in found) return { kind: 'unavailable', why: found.kind }
    const recordings = await this.audio.lengths()
    const section = mockSections.find((each) => found.tasks.some(({ part }) => sectionOf(part) === each))!
    const formId = (await this.formId(number))!
    return this.mocks.begin({
      deadline: new Date(now.getTime() + sectionMs(section, found.tasks, recordings, this.clock.factor)),
      form: formId,
      now,
      section,
      tasks: found.tasks.map(({ id }) => id),
    })
  }

  /** A mock: its open section, or its result once the written exam is closed. Null when the learner has no such mock. */
  async view(id: unknown, now: Date): Promise<MockView | null> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock) return null
    if (mock.finishedAt !== null) {
      const result = await this.result(mock)
      return result && { kind: 'result', result }
    }
    const section = await this.sectionView(mock, now)
    return section && { kind: 'section', ...section }
  }

  /** Keeps answers to the open section as they are given. With none it tells what is kept and how much time is left. */
  async save(id: unknown, section: unknown, changes: unknown, now: Date): Promise<SavedAnswers> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock) return { kind: 'gone' }
    if (mock.finishedAt !== null || mock.section !== section || !isSection(section)) return { kind: 'finished' }
    const tasks = await this.tasksOf(mock)
    const saved = await this.mocks.save(mock.id, section, cleanMockChanges(changes, this.itemsOf(tasks, section)), now)
    if (!saved) return { kind: 'finished' }
    return { answeredAt: saved.answeredAt, answers: saved.answers, kind: 'open', msLeft: msLeft(saved.deadline, now), now: now.getTime() }
  }

  /** Ends a section, with the last answers if they are in time; nothing when it is not the open one. */
  async endSection(id: unknown, section: unknown, changes: unknown, now: Date): Promise<void> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock || mock.finishedAt !== null || mock.section !== section || !isSection(section)) return
    const tasks = await this.tasksOf(mock)
    await this.end(mock, tasks, cleanMockChanges(changes, this.itemsOf(tasks, section)), now)
  }

  /** Hören: the recording of a task has begun to play. */
  async played(id: unknown, task: unknown, now: Date): Promise<void> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section === 'hoeren' && isId(task) && mock.formTasks.includes(task)) await this.mocks.markPlayed(mock.id, task)
  }

  /** The sound of a recording of the open Hören, until it has begun to play: it plays once. */
  async recording(id: unknown, task: unknown, now: Date): Promise<Buffer | null> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'hoeren' || !isId(task) || !mock.formTasks.includes(task) || mock.played.includes(task)) return null
    const audio = await this.audio.of(task)
    return audio && this.audio.sound(audio.recording.file)
  }

  /** Schreiben: begins the letter of task A or B. The choice stays. */
  async chooseLetter(id: unknown, task: unknown, now: Date): Promise<void> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'schreiben' || isOver(mock.deadline, now) || !isId(task)) return
    const tasks = await this.tasksOf(mock)
    if (!tasks.some((each) => each.task.id === task && each.task.part === 'schreiben')) return
    if (await this.letters.findOfMock(mock.id)) return
    await this.letters.begin(task, 'exam', { plan: emptyPlan(), text: '' }, crypto.randomUUID(), mock.id)
  }

  /** Schreiben: keeps the letter while the section is open and in time. */
  async saveLetter(id: unknown, sent: unknown, now: Date): Promise<SaveResult> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'schreiben' || isOver(mock.deadline, now)) return { kind: 'closed' }
    const letter = await this.letters.findOfMock(mock.id)
    if (!letter || (sent as { id?: unknown })?.id !== letter.id) return { kind: 'closed' }
    return this.writing.save(sent)
  }

  /** Schreiben: the letter as the page that keeps it reads it anew; null once it is no draft of an open Schreiben. */
  async letterView(id: unknown, now: Date): Promise<null | WritingView> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'schreiben') return null
    const letter = await this.letters.findOfMock(mock.id)
    const task = letter && (await this.exam.getTasksWithAnswers([letter.task], { retired: true }))[0]
    if (!letter || !task) return null
    return {
      comparison: null,
      earlier: [],
      first: toLetterView(letter, () => []),
      isRetired: false,
      mode: 'exam',
      model: null,
      second: null,
      secondsLeft: Math.floor(msLeft(mock.deadline!, now) / 1000),
      task: toLetterTask(task.task),
      topics: [],
    }
  }

  /** Schreiben: keeps the letter as the page sends it, if in time, and ends the section. */
  async handInLetter(id: unknown, sent: unknown, now: Date): Promise<HandInResult> {
    const saved = await this.saveLetter(id, sent, now)
    if (saved.kind === 'not-taken' || saved.kind === 'other-copy') return { kind: saved.kind }
    await this.endSection(id, 'schreiben', {}, now)
    return { kind: saved.kind === 'saved' ? 'handed-in' : 'closed' }
  }

  /** Schreiben without a grade by the AI: the points a person gave the letter; null takes them back. */
  async typePoints(id: unknown, area: unknown, points: unknown): Promise<boolean> {
    const mock = isId(id) ? await this.mocks.find(id) : null
    if (!mock || mock.finishedAt === null || (area !== 'schreiben' && area !== 'sprechen')) return false
    const { max, step } = levelAreaPoints[area]
    if (points !== null && !(typeof points === 'number' && points >= 0 && points <= max && Number.isInteger(points / step))) return false
    if (area === 'schreiben' && (await this.schreibenOf(mock, await this.tasksOf(mock))).kind === 'graded') return false
    await this.mocks.typePoints(mock.id, area, points)
    return true
  }

  /** The form by its number, as a mock may take it; or why it can't. */
  /** The closed mocks, the newest first, for the results beside the exams on paper. Without the items. */
  async results(now = new Date()): Promise<MockListed[]> {
    const closed = (await this.catchUpAll(now)).filter(({ finishedAt }) => finishedAt !== null)
    closed.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id)
    const listed = await Promise.all(closed.map((mock) => this.result(mock)))
    return listed.flatMap((each) => {
      if (!each) return []
      const { attemptNumber, day, form, id, isWhole, points, result } = each
      return [{ attemptNumber, day, form, id, isWhole, points, result }]
    })
  }

  /** The answer sheet of a form to print: every item of Hören and Lesen with its number and the marks it can take. */
  async sheet(number: unknown): Promise<MockSheet | null> {
    const form = isId(number) ? await this.form(number) : null
    if (!form || 'kind' in form) return null
    const tasks = await this.exam.getTasksWithAnswers(form.tasks.map(({ id }) => id), {})
    const items = [...this.itemsOf(tasks, 'hoeren'), ...this.itemsOf(tasks, 'lesen')]
    return {
      form: { number: form.number, title: form.title },
      hasSchreiben: tasks.some(({ task }) => task.part === 'schreiben'),
      items: items.map(({ item, number: numbered, part, targets }) => ({ choices: acceptedAnswers(item, { part, targets }), number: numbered, part })),
    }
  }

  /** Sprechen with a partner (#151): the form's speaking tasks in order (part 2 has A's and B's), once the written exam is closed. */
  async speaking(id: unknown, now: Date): Promise<null | SpeakingTaskView[]> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock || mock.finishedAt === null) return null
    const tasks = (await this.tasksOf(mock)).filter(({ task }) => isSpeakingPart(task.part)).sort((a, b) => a.task.part.localeCompare(b.task.part))
    const views = await Promise.all(tasks.map(async (each) => toSpeakingView(each, each.task.part === 'sprechen-2' ? await this.speakingTasks.findPhoto(each.task.id, { inForm: true }) : null)))
    return views.flatMap((view) => (view ? [view] : []))
  }

  /** Sprechen alone (#151): parts 1 and 2, once the written exam is closed; null before, and for a form without them. */
  async speakingAlone(id: unknown, now: Date): Promise<null | SprechenAlone> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    return mock && mock.finishedAt !== null ? this.aloneOf(mock, await this.tasksOf(mock)) : null
  }

  /** The points of Sprechen by the official criteria, as the partner or examiner gave them; false if one is not valid. */
  async rateSprechen(id: unknown, sheet: unknown): Promise<boolean> {
    if (typeof sheet !== 'object' || sheet === null) return false
    const given = sheet as Record<string, unknown>
    const points = Object.fromEntries(Object.keys(sprechenCriteria).map((criterion) => [criterion, given[criterion]])) as SprechenPoints
    let total: number
    try {
      if (Object.values(points).some((each) => typeof each !== 'number')) return false
      total = sprechenPoints(points)
    } catch {
      return false
    }
    return this.typePoints(id, 'sprechen', total)
  }

  /** A form as its files to print need it (#151): the tasks of Hören, Lesen and Schreiben, the answer sheet and the key. */
  async printable(number: unknown, now: Date): Promise<PrintForm | null> {
    const form = isId(number) ? await this.form(number) : null
    if (!form || 'kind' in form) return null
    // No answer key while a mock is open (#151).
    const isOpen = (await this.catchUpAll(now)).some(({ finishedAt }) => finishedAt === null)
    const tasks = (await this.exam.getTasksWithAnswers(form.tasks.map(({ id }) => id), {})).filter(({ task }) => sectionOf(task.part) !== null)
    const items = [...this.itemsOf(tasks, 'hoeren'), ...this.itemsOf(tasks, 'lesen')]
    const byId = new Map(tasks.map((each) => [each.task.id, each]))
    const letters = tasks.filter(({ task }) => task.part === 'schreiben').map(({ task }) => task.id)
    return {
      form: { number: form.number, title: form.title },
      items: items.map(({ item, number: numbered, part, targets }) => ({ choices: acceptedAnswers(item, { part, targets }), number: numbered, part })),
      key: isOpen ? null : items.map(({ index, number: numbered, task }) => ({ explanation: byId.get(task)!.explanations[index], number: numbered, right: byId.get(task)!.answers[index] })),
      tasks: tasks.map(({ task }) => toPrintTask(task, items, letters)),
    }
  }

  /** The letter of a closed mock for a person to rate, with the grade by AI only when asked for and there is one. */
  async letterToRate(id: unknown, withGrade: boolean): Promise<PrintLetter | null> {
    if (!isId(id)) return null
    const mock = await this.mocks.find(id)
    if (!mock || mock.finishedAt === null) return null
    const letter = await this.letters.findOfMock(mock.id)
    const [task] = letter ? await this.exam.getTasksWithAnswers([letter.task], { retired: true }) : []
    if (!letter || !task) return null
    const tasks = await this.tasksOf(mock)
    const letters = tasks.filter(({ task: each }) => each.part === 'schreiben').map(({ task: each }) => each.id)
    // Only a grade an AI gave: a letter too short to be read has none.
    const grade = withGrade && letter.state === 'done' && letter.verdict && !('tooShort' in letter.verdict) ? gradeOf(letter.verdict) : null
    return {
      aiGrade: grade && { criteria: Object.fromEntries(grade.criteria.map(({ criterion, points }) => [criterion, points])) as Record<keyof typeof schreibenCriteria, number>, points: grade.points },
      task: toPrintTask(task.task, [], letters),
      text: letter.text,
    }
  }

  /**
   * The marks of a printed answer sheet, typed in afterwards (#151): a closed mock, scored as one on screen. A mark an
   * item can not take counts as none. Schreiben then waits for the points a person gave the letter.
   */
  async typeSheet(number: unknown, marks: unknown, now: Date): Promise<{ kind: 'typed'; mock: number } | { kind: 'unavailable' }> {
    const form = isId(number) ? await this.form(number) : null
    const formId = form && !('kind' in form) ? await this.formId(form.number) : null
    if (!form || 'kind' in form || formId === null) return { kind: 'unavailable' }
    const tasks = await this.exam.getTasksWithAnswers(form.tasks.map(({ id }) => id), {})
    const sent = (typeof marks === 'object' && marks !== null ? marks : {}) as Record<string, unknown>
    const answers: GivenAnswers = Object.fromEntries(
      [...this.itemsOf(tasks, 'hoeren'), ...this.itemsOf(tasks, 'lesen')].flatMap(({ item, number: numbered, part, targets }) => {
        const mark = sent[numbered]
        return typeof mark === 'string' && acceptedAnswers(item, { part, targets }).includes(mark) ? [[String(numbered), mark]] : []
      }),
    )
    const { points, results } = gradeWritten(tasks, answers)
    const mock = await this.mocks.typeSheet({ answers, form: formId, now, points, results, tasks: tasks.map(({ task }) => task.id) })
    return { kind: 'typed', mock }
  }

  private async form(number: number): Promise<MockForm | { kind: Unavailable }> {
    const found = await this.exam.getForm(number, { excerpt: this.clock.shortForms })
    if (!found || found.kind === 'incomplete') return { kind: 'incomplete' }
    const recordings = await this.audio.lengths()
    if (found.form.tasks.some(({ id, part }) => sectionOf(part) === 'hoeren' && !recordings.has(id))) return { kind: 'no-audio' }
    return { isWhole: found.kind === 'whole', number, tasks: found.form.tasks, title: found.form.title }
  }

  private async formId(number: number): Promise<null | number> {
    const found = await this.exam.getForm(number, { excerpt: true })
    return found?.kind === 'incomplete' ? null : (found?.form.id ?? null)
  }

  /** The form's tasks as the mock began with them, with everything: for the server's own work only. */
  /** How far parts 1 and 2 done alone are, with their grades by AI. */
  private async aloneOf(mock: StoredMock, tasks: readonly ExamTaskWithAnswers[]): Promise<null | SprechenAlone> {
    const alone = aloneTasks(tasks.map(({ task }) => ({ id: task.id, part: task.part })))
    if (alone.length === 0) return null
    const answers = await this.spoken.answersOfMock(mock.id)
    const parts = alone.map(({ id, part }) => {
      const answer = answers.find((each) => each.task === id)
      const grade = answer?.state === 'done' && answer.verdict ? spokenGradeOf(part, answer.verdict as StoredSpeakingVerdict) : null
      return {
        criteria: grade?.criteria ?? null,
        view: { part, points: grade ? grade.criteria.reduce((sum, { points }) => sum + points, 0) : null, state: answer?.state ?? ('not-begun' as const), task: id },
      }
    })
    const graded = parts.flatMap(({ criteria }) => (criteria ? [criteria] : []))
    return { parts: parts.map(({ view }) => view), points: graded.length === alone.length ? alonePoints(graded) : null }
  }

  private async tasksOf(mock: StoredMock): Promise<ExamTaskWithAnswers[]> {
    return this.exam.getTasksWithAnswers(mock.formTasks, { retired: true })
  }

  private itemsOf(tasks: readonly ExamTaskWithAnswers[], section: MockSection) {
    const byId = new Map(tasks.map((each) => [each.task.id, each.task]))
    return numberedItems(tasks.map(({ task }) => ({ id: task.id, items: task.items.length, part: task.part })))
      .filter(({ task }) => sectionOf(byId.get(task)!.part) === section)
      .map((numbered) => {
        const task = byId.get(numbered.task)!
        return { ...numbered, item: task.items[numbered.index], part: task.part, targets: targetsOf(task) }
      })
  }

  /** Every mock of the learner, with its form's number; one whose time ran out while nobody looked is closed first. */
  private async catchUpAll(now: Date): Promise<(StoredMock & { formNumber: null | number })[]> {
    const mocks = await this.mocks.findAll()
    for (const mock of mocks.filter((each) => each.finishedAt === null && isOver(each.deadline, now))) await this.catchUp(mock.id, now)
    const all = await this.mocks.findAll()
    const numbers = await this.formNumbers()
    return all.map((mock) => ({ ...mock, formNumber: mock.form === null ? null : (numbers.get(mock.form) ?? null) }))
  }

  private async formNumbers(): Promise<Map<number, number>> {
    const listed = await this.exam.listForms()
    const ids = await Promise.all(listed.map(async ({ number }) => [await this.formId(number), number] as const))
    return new Map(ids.flatMap(([id, number]) => (id === null ? [] : [[id, number]])))
  }

  /** The mock, after ending each section whose time is up: the next one began when it ended. */
  private async catchUp(id: number, now: Date): Promise<null | StoredMock> {
    let mock = await this.mocks.find(id)
    let tasks: ExamTaskWithAnswers[] | null = null
    while (mock && mock.finishedAt === null && isOver(mock.deadline, now)) {
      tasks ??= await this.tasksOf(mock)
      await this.end(mock, tasks, {}, now)
      mock = await this.mocks.find(id)
    }
    if (mock?.finishedAt !== null && mock) await this.handInDraft(mock)
    return mock
  }

  /** Ends the open section: the next one begins when this one ended, or the written exam is closed. */
  private async end(mock: StoredMock, tasks: readonly ExamTaskWithAnswers[], changes: Changes, now: Date): Promise<void> {
    const section = mock.section!
    const at = mock.deadline && mock.deadline < now ? mock.deadline : now
    const has = (each: MockSection) => tasks.some(({ task }) => sectionOf(task.part) === each)
    let next = nextSection(section)
    while (next && !has(next)) next = nextSection(next)
    const recordings = next === 'hoeren' ? await this.audio.lengths() : new Map<number, number>()
    const sectionEnd: SectionEnd = next
      ? { at, deadline: new Date(at.getTime() + sectionMs(next, tasks.map(({ task }) => task), recordings, this.clock.factor)), kind: 'next', section: next }
      : { at, grade: (answers) => gradeWritten(tasks, answers), kind: 'closed' }
    await this.mocks.endSection(mock.id, section, changes, now, () => sectionEnd)
    if (sectionEnd.kind === 'closed') await this.handInDraft(mock)
  }

  /** The letter of a closed mock is handed in as it was saved by the end. */
  private async handInDraft(mock: StoredMock): Promise<void> {
    const letter = await this.letters.findOfMock(mock.id)
    if (letter?.state === 'draft') await this.writing.handInStored(letter.id)
  }

  private async sectionView(mock: StoredMock, now: Date): Promise<MockSectionView | null> {
    const tasks = await this.tasksOf(mock)
    const form = await this.formOf(mock)
    const base = { form, id: mock.id, msLeft: msLeft(mock.deadline!, now) }
    const section = mock.section!
    if (section === 'schreiben') {
      const letter = await this.letters.findOfMock(mock.id)
      return {
        ...base,
        account: Number(this.learner.id),
        letter: letter && toLetterView(letter, () => []),
        letterTask: letter?.task ?? null,
        section,
        tasks: tasks.filter(({ task }) => task.part === 'schreiben').map(({ task }) => toLetterTask(task)),
      }
    }
    const numbered = this.itemsOf(tasks, section)
    const shown = tasks.filter(({ task }) => sectionOf(task.part) === section).map(({ task }) => toMockTask(task, numbered))
    const kept = { answeredAt: mock.answeredAt, answers: mock.answers }
    if (section === 'lesen') return { ...base, ...kept, section, tasks: shown }
    const run = hoerenRun(shown, await this.audio.lengths(), this.clock.factor)
    return { ...base, ...kept, played: mock.played, run, section, tasks: shown }
  }

  private async formOf(mock: StoredMock): Promise<{ number: number; title: string }> {
    const listed = await this.exam.listForms()
    const numbers = await this.formNumbers()
    const number = mock.form === null ? null : (numbers.get(mock.form) ?? null)
    return { number: number ?? 0, title: listed.find((each) => each.number === number)?.title ?? '' }
  }

  private async schreibenOf(mock: StoredMock, tasks: readonly ExamTaskWithAnswers[]): Promise<SchreibenScore> {
    const letter = await this.letters.findOfMock(mock.id)
    if (letter?.state === 'done' && letter.verdict) return { byAi: !('tooShort' in letter.verdict), kind: 'graded', points: gradeOf(letter.verdict).points }
    if (mock.schreiben !== null) return { kind: 'typed', points: mock.schreiben }
    const hasSchreiben = tasks.some(({ task }) => task.part === 'schreiben')
    // On paper the letter is on paper too.
    if (mock.onPaper && hasSchreiben) return { kind: 'open', why: 'paper' }
    if (!letter) return hasSchreiben ? { kind: 'not-written' } : { kind: 'none' }
    if (letter.state === 'waiting' || letter.state === 'running' || letter.state === 'draft') return { kind: 'grading' }
    return { kind: 'open', why: letter.failure === 'not-allowed' || letter.failure === 'no-consent' ? 'no-ai' : 'failed' }
  }

  private async result(mock: StoredMock): Promise<MockResultView | null> {
    const tasks = await this.tasksOf(mock)
    const form = await this.formOf(mock)
    const byId = new Map(tasks.map((task) => [task.task.id, task]))
    const numbered = numberedItems(tasks.map(({ task }) => ({ id: task.id, items: task.items.length, part: task.part })))
    const items = numbered.flatMap(({ index, number, task: id }) => {
      const task = byId.get(id)
      if (!task) return []
      const { options, prompt: asked, type } = task.task.items[index]
      const { part, statements, texts } = task.task
      const prompt = asked ?? (part === 'hoeren-4' ? `Person ${index + 1}` : null)
      return [{
        explanation: task.explanations[index],
        given: mock.answers[number] ?? null,
        isRight: mock.results?.[number] === true,
        item: { index, number, options, prompt, type },
        number,
        part,
        prompt,
        proof: proofOf(task, index),
        right: task.answers[index],
        targets: part === 'hoeren-4' ? statements : part === 'lesen-2' ? texts.map(({ body, heading }) => heading ?? body.slice(0, 30)) : [],
        topic: null,
      }]
    })
    const letterRow = await this.letters.findOfMock(mock.id)
    const letterTask = letterRow ? byId.get(letterRow.task) : undefined
    const schreiben = await this.schreibenOf(mock, tasks)
    const hasSchreiben = tasks.some(({ task }) => task.part === 'schreiben')
    const points = {
      'hoeren-lesen': mock.hoerenLesen,
      hoerenLesenMax: numbered.length,
      schreiben: !hasSchreiben ? null : schreiben.kind === 'graded' || schreiben.kind === 'typed' ? schreiben.points : schreiben.kind === 'not-written' ? 0 : null,
      sprechen: mock.sprechen,
    }
    const isWhole = isWholeForm(tasks.map(({ task }) => task))
    return {
      alone: await this.aloneOf(mock, tasks),
      attemptNumber: mock.attemptNumber,
      day: mock.day,
      form,
      hasSprechen: tasks.some(({ task }) => isSpeakingPart(task.part)),
      id: mock.id,
      isWhole,
      items,
      letter: letterRow && letterTask ? letterOf(letterRow, letterTask) : null,
      points,
      result: isWhole ? paperResult({ 'hoeren-lesen': points['hoeren-lesen'], schreiben: points.schreiben, sprechen: points.sprechen }) : null,
      schreiben,
      sprechen: mock.sprechen,
    }
  }
}

/** Hören and Lesen: each item right or not, by its number, and the points, one for each right item. */
function gradeWritten(tasks: readonly ExamTaskWithAnswers[], answers: GivenAnswers): { points: number; results: ItemResults } {
  const byId = new Map(tasks.map((task) => [task.task.id, task]))
  const numbered = numberedItems(tasks.map(({ task }) => ({ id: task.id, items: task.items.length, part: task.part })))
  const results = Object.fromEntries(
    numbered.map(({ index, number, task }) => [number, graded([index], byId.get(task)!.answers, { [index]: answers[number] ?? null })[index] === true]),
  )
  return { points: Object.values(results).filter(Boolean).length, results }
}

function toPrintTask(task: ExamTaskView, items: readonly (NumberedItem & { item: ExamTaskView['items'][number] })[], letters: readonly number[]): PrintTask {
  const own = items.filter((each) => each.task === task.id)
  const place = letters.indexOf(task.id)
  return {
    items: own.map(({ index, item, number }) => ({ number, options: item.options, prompt: item.prompt ?? (task.part === 'hoeren-4' ? `Person ${index + 1}` : null) })),
    letter: place === 0 ? 'A' : place === 1 ? 'B' : null,
    part: task.part,
    points: task.points,
    situation: task.situation,
    statements: task.statements,
    texts: task.texts,
  }
}

function letterOf(letter: Submission, { explanation, modelAnswer, task }: ExamTaskWithAnswers): MockResultView['letter'] {
  return { model: modelAnswer ? { explanation, text: modelAnswer } : null, task: toLetterTask(task), text: letter.text }
}

/** A task of Hören or Lesen as a section shows it. Hören 4 asks about people: on paper they are numbered. */
function toMockTask(task: ExamTaskView, numbered: readonly (NumberedItem & { item: unknown })[]): MockTask {
  const items: MockItem[] = numbered
    .filter((each) => each.task === task.id)
    .map(({ index, number }) => {
      const { options, prompt, type } = task.items[index]
      return { index, number, options, prompt: prompt ?? (task.part === 'hoeren-4' ? `Person ${index + 1}` : null), type }
    })
  return {
    example: task.part === 'hoeren-4' && task.exampleAnswer ? { statement: task.exampleAnswer } : null,
    id: task.id,
    items,
    part: task.part,
    situation: task.situation,
    statements: task.statements,
    texts: task.texts.map(({ body, heading }) => ({ heading, pieces: textPieces(body, {}) })),
  }
}

export function mockServiceFor(
  learner: Learner,
  { ai, clock = mockClock(), gradeSoon, payload = getPayloadClient }: { ai?: AiService; clock?: MockClock; gradeSoon?: () => void; payload?: () => Promise<Payload> } = {},
): MockService {
  const writer = { accountStatus: 'active' as const, ...learner }
  return new MockService(
    learner,
    new ExamService(payload),
    new PayloadMocks(learner, payload),
    new ExamAudioRepository(payload),
    writingServiceFor(writer, { ai, gradeSoon, payload }),
    new SubmissionRepository(learner, payload),
    clock,
    new SpeakingTaskRepository(payload),
    new SpokenAnswerRepository(learner, payload),
  )
}
