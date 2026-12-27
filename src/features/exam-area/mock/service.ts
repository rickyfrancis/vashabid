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
import { RehearsedSubmissions, SubmissionRepository, type Submission } from '../writing/repository'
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
import { PayloadMocks, RehearsedMocks, type SectionEnd, type StoredMock } from './repository'
import type { Rehearsal } from '../rehearsal'
import { aloneTasks, alonePoints, cleanMockChanges, hoerenRun, isWholeForm, mockSections, nextSection, numberedItems, sectionMs, sectionOf, type FormTask, type MockSection, type NumberedItem } from './rules'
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
/** The tasks as a mock keeps them when it begins: their parts and how many items each has. */
const formTasksOf = (tasks: readonly (ExamTaskView | ExamTaskWithAnswers)[]): FormTask[] =>
  tasks.map((each) => ('task' in each ? each.task : each)).map(({ id, items, part }) => ({ id, items: items.length, part }))
/** Failures of grading that asking again does not mend. */
const FINAL_FAILURES: readonly string[] = ['not-allowed', 'no-consent']
const toLetterTask = ({ id, points, situation, topic }: ExamTaskView): MockLetterTask => ({ id, points, situation: situation ?? '', topic })

/** A form as a mock needs it: its tasks in exam order, without answers. */
interface MockForm {
  id: number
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

  /** The forms, each with whether it can be taken, and the mock that is open with the number of its form. */
  async forms(now = new Date()): Promise<{ forms: MockFormListing[]; open: null | number; openForm: null | number }> {
    const [listed, mocks] = await Promise.all([this.exam.listForms(), this.catchUpAll(now)])
    const forms = await Promise.all(
      listed.map(async ({ number, title }) => {
        const found = await this.form(number)
        const done = mocks.filter((mock) => mock.finishedAt !== null && mock.formNumber === number).length
        return { done, number, status: 'kind' in found ? found.kind : ('available' as const), title }
      }),
    )
    const open = mocks.find((mock) => mock.finishedAt === null)
    return { forms, open: open?.id ?? null, openForm: open?.formNumber ?? null }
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
    return this.mocks.begin({
      deadline: new Date(now.getTime() + sectionMs(section, found.tasks, recordings, this.clock.factor)),
      form: found.id,
      now,
      section,
      tasks: formTasksOf(found.tasks),
    })
  }

  /** A mock: its open section, or its result once the written exam is closed. Null when the learner has no such mock. */
  async view(id: unknown, now: Date): Promise<MockView | null> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock) return null
    if (mock.finishedAt !== null) {
      const withheld = await this.isWithheld(mock, now)
      const result = await this.result(mock, await this.formOf(mock), { withheld })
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
    const saved = await this.mocks.save(mock.id, section, cleanMockChanges(changes, this.itemsOf(tasks, section, mock.formTasks)), now)
    if (!saved) return { kind: 'finished' }
    return { answeredAt: saved.answeredAt, answers: saved.answers, kind: 'open', msLeft: msLeft(saved.deadline, now), now: now.getTime() }
  }

  /** Ends a section, with the last answers if they are in time; nothing when it is not the open one. */
  async endSection(id: unknown, section: unknown, changes: unknown, now: Date): Promise<void> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (!mock || mock.finishedAt !== null || mock.section !== section || !isSection(section)) return
    const tasks = await this.tasksOf(mock)
    await this.end(mock, tasks, cleanMockChanges(changes, this.itemsOf(tasks, section, mock.formTasks)), now)
  }

  /** Hören: the recording of a task has begun to play. */
  async played(id: unknown, task: unknown, now: Date): Promise<void> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section === 'hoeren' && isId(task) && mock.formTasks.some(({ id }) => id === task)) await this.mocks.markPlayed(mock.id, task)
  }

  /** The sound of a recording of the open Hören, until it has begun to play: it plays once. */
  async recording(id: unknown, task: unknown, now: Date): Promise<Buffer | null> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'hoeren' || !isId(task) || !mock.formTasks.some(({ id }) => id === task) || mock.played.includes(task)) return null
    const audio = await this.audio.of(task)
    return audio && this.audio.sound(audio.recording.file)
  }

  /**
   * Schreiben: begins the letter of task A or B. The choice stays: of two windows choosing at once, one letter is kept.
   * `chosen` once the mock has its letter, `failed` when the page should say it was not.
   */
  async chooseLetter(id: unknown, task: unknown, now: Date): Promise<'chosen' | 'failed'> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'schreiben' || isOver(mock.deadline, now) || !isId(task)) return 'failed'
    if (!mock.formTasks.some((each) => each.id === task && each.part === 'schreiben')) return 'failed'
    return (await this.mocks.beginLetter(mock.id, task, now, crypto.randomUUID())) ? 'chosen' : 'failed'
  }

  /** Schreiben: keeps the letter while the section is open and in time. */
  async saveLetter(id: unknown, sent: unknown, now: Date): Promise<SaveResult> {
    const mock = isId(id) ? await this.catchUp(id, now) : null
    if (mock?.section !== 'schreiben' || isOver(mock.deadline, now)) return { kind: 'closed' }
    const letter = await this.letters.findOfMock(mock.id)
    if (!letter || (sent as { id?: unknown })?.id !== letter.id) return { kind: 'closed' }
    // With the mock locked: the section can not end between the check of its deadline and the save.
    return (await this.mocks.whileSchreibenOpen(mock.id, now, () => this.writing.save(sent, { mock: mock.id }))) ?? { kind: 'closed' }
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

  /**
   * Schreiben without a grade by the AI: the points a person gave the letter; null takes them back. Not over a grade, and
   * not for a letter never written, which has 0. Sprechen's points come only from the sheet of its criteria (`rateSprechen`).
   */
  async typePoints(id: unknown, area: unknown, points: unknown): Promise<boolean> {
    const mock = isId(id) ? await this.mocks.find(id) : null
    if (!mock || mock.finishedAt === null || area !== 'schreiben' || !isAreaPoints('schreiben', points)) return false
    const { kind } = await this.schreibenOf(mock)
    if (kind !== 'open' && kind !== 'typed') return false
    await this.mocks.typePoints(mock.id, 'schreiben', points)
    return true
  }

  /** Schreiben whose grading failed for a reason that passes: sent to be graded again. True when it is on its way to a grade. */
  async gradeLetterAgain(id: unknown): Promise<boolean> {
    const mock = isId(id) ? await this.mocks.find(id) : null
    if (!mock || mock.finishedAt === null) return false
    const letter = await this.letters.findOfMock(mock.id)
    // Asked for already, as from another tab: it is on its way.
    if (letter?.state === 'waiting' || letter?.state === 'running') return true
    if (letter?.state !== 'failed' || (letter.failure !== null && FINAL_FAILURES.includes(letter.failure))) return false
    return this.writing.gradeAgain(letter.id)
  }

  /** The form by its number, as a mock may take it; or why it can't. */
  /** The closed mocks, the newest first, for the results beside the exams on paper. Without the items. */
  async results(now = new Date()): Promise<MockListed[]> {
    const closed = (await this.catchUpAll(now)).filter(({ finishedAt }) => finishedAt !== null)
    closed.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id)
    const forms = await this.formsOf(closed)
    const listed = await Promise.all(closed.map((mock) => this.result(mock, (mock.form === null ? undefined : forms.get(mock.form)) ?? { number: 0, title: '' })))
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
    return mock && mock.finishedAt !== null ? this.aloneOf(mock) : null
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
    const mock = isId(id) ? await this.mocks.find(id) : null
    if (!mock || mock.finishedAt === null || !mock.formTasks.some(({ part }) => isSpeakingPart(part)) || !isAreaPoints('sprechen', total)) return false
    await this.mocks.typePoints(mock.id, 'sprechen', total)
    return true
  }

  /**
   * A form as its files to print need it (#151): the tasks of Hören, Lesen and Schreiben, the answer sheet and the key.
   * No key while a mock is open, and not the questions of the form of the open mock: they would show what comes next.
   */
  async printable(number: unknown, now: Date): Promise<PrintForm | null> {
    const form = isId(number) ? await this.form(number) : null
    if (!form || 'kind' in form) return null
    const open = (await this.catchUpAll(now)).find(({ finishedAt }) => finishedAt === null)
    const questions = open?.form !== form.id
    const tasks = (await this.exam.getTasksWithAnswers(form.tasks.map(({ id }) => id), {})).filter(({ task }) => sectionOf(task.part) !== null)
    const items = [...this.itemsOf(tasks, 'hoeren'), ...this.itemsOf(tasks, 'lesen')]
    const byId = new Map(tasks.map((each) => [each.task.id, each]))
    const letters = tasks.filter(({ task }) => task.part === 'schreiben').map(({ task }) => task.id)
    return {
      form: { number: form.number, title: form.title },
      hasLetter: letters.length > 0,
      items: items.map(({ item, number: numbered, part, targets }) => ({ choices: acceptedAnswers(item, { part, targets }), number: numbered, part })),
      key: open ? null : items.map(({ index, number: numbered, task }) => ({ explanation: byId.get(task)!.explanations[index], number: numbered, right: byId.get(task)!.answers[index] })),
      questions,
      tasks: questions ? tasks.map(({ task }) => toPrintTask(task, items, letters)) : [],
    }
  }

  /**
   * The letter of a closed mock for a person to rate, with the grade by AI only when asked for and there is one. Not while
   * another mock of its form is open: its task is one of that form's.
   */
  async letterToRate(id: unknown, withGrade: boolean, now = new Date()): Promise<PrintLetter | null> {
    if (!isId(id)) return null
    const mock = await this.mocks.find(id)
    if (!mock || mock.finishedAt === null || (await this.isWithheld(mock, now))) return null
    const letter = await this.letters.findOfMock(mock.id)
    const [task] = letter ? await this.exam.getTasksWithAnswers([letter.task], { retired: true }) : []
    if (!letter || !task) return null
    const letters = mock.formTasks.filter(({ part }) => part === 'schreiben').map(({ id: each }) => each)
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
  async typeSheet(number: unknown, marks: unknown, now: Date): Promise<{ kind: 'open' | 'typed'; mock: number } | { kind: 'unavailable' }> {
    const form = isId(number) ? await this.form(number) : null
    if (!form || 'kind' in form) return { kind: 'unavailable' }
    // A mock that ran out while nobody looked is closed first; one that is open refuses the marks (in the lock too).
    await this.catchUpAll(now)
    const tasks = await this.exam.getTasksWithAnswers(form.tasks.map(({ id }) => id), {})
    const sent = (typeof marks === 'object' && marks !== null ? marks : {}) as Record<string, unknown>
    const answers: GivenAnswers = Object.fromEntries(
      [...this.itemsOf(tasks, 'hoeren'), ...this.itemsOf(tasks, 'lesen')].flatMap(({ item, number: numbered, part, targets }) => {
        const mark = sent[numbered]
        return typeof mark === 'string' && acceptedAnswers(item, { part, targets }).includes(mark) ? [[String(numbered), mark]] : []
      }),
    )
    const formTasks = formTasksOf(tasks)
    const { points, results } = gradeWritten(tasks, answers, formTasks)
    return this.mocks.typeSheet({ answers, form: form.id, now, points, results, tasks: formTasks })
  }

  private async form(number: number): Promise<MockForm | { kind: Unavailable }> {
    const found = await this.exam.getForm(number, { excerpt: this.clock.shortForms })
    if (!found || found.kind === 'incomplete') return { kind: 'incomplete' }
    const recordings = await this.audio.lengths()
    if (found.form.tasks.some(({ id, part }) => sectionOf(part) === 'hoeren' && !recordings.has(id))) return { kind: 'no-audio' }
    return { id: found.form.id, isWhole: found.kind === 'whole', number, tasks: found.form.tasks, title: found.form.title }
  }

  /** The form's tasks as the mock began with them, with everything: for the server's own work only. */
  /** How far parts 1 and 2 done alone are, with their grades by AI. */
  private async aloneOf(mock: StoredMock): Promise<null | SprechenAlone> {
    const alone = aloneTasks(mock.formTasks)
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

  /** While another mock of the same form is open, nothing of a closed one's answers or tasks (#151, fix 6). */
  private async isWithheld(mock: StoredMock, now: Date): Promise<boolean> {
    return (await this.catchUpAll(now)).some((each) => each.finishedAt === null && each.form !== null && each.form === mock.form)
  }

  /** The tasks of the mock that are still there, with everything: for the server's own work only. */
  private async tasksOf(mock: StoredMock): Promise<ExamTaskWithAnswers[]> {
    return this.exam.getTasksWithAnswers(mock.formTasks.map(({ id }) => id), { retired: true })
  }

  /**
   * The items of a section, numbered from `formTasks`: as the mock began with them, so a task taken back later leaves its
   * numbers empty instead of moving the others (#151, fix 7). An item no longer there is left out.
   */
  private itemsOf(tasks: readonly ExamTaskWithAnswers[], section: MockSection, formTasks: readonly FormTask[] = formTasksOf(tasks)) {
    const byId = new Map(tasks.map((each) => [each.task.id, each.task]))
    return numberedItems(formTasks)
      .filter(({ index, task }) => sectionOf(formTasks.find(({ id }) => id === task)!.part) === section && byId.get(task)?.items[index] !== undefined)
      .map((numbered) => {
        const task = byId.get(numbered.task)!
        return { ...numbered, item: task.items[numbered.index], part: task.part, targets: targetsOf(task) }
      })
  }

  /** Every mock of the learner, with its form's number; one whose time ran out while nobody looked is closed first. */
  private async catchUpAll(now: Date): Promise<(StoredMock & { formNumber: null | number })[]> {
    await this.handInOverdue(now)
    const all = await this.mocks.findAll()
    const forms = await this.formsOf(all)
    return all.map((mock) => ({ ...mock, formNumber: mock.form === null ? null : (forms.get(mock.form)?.number ?? null) }))
  }

  /** The number and title of the forms of mocks, in one read, also of forms no longer given (#151, fix 8). */
  private formsOf(mocks: readonly StoredMock[]): Promise<Map<number, { number: number; title: string }>> {
    return this.exam.formsByIds(mocks.flatMap(({ form }) => (form === null ? [] : [form])))
  }

  /** Ends every section whose time ran out, of every mock, as any look at the mocks does. */
  async handInOverdue(now: Date): Promise<void> {
    for (const mock of await this.mocks.findAll()) if (mock.finishedAt === null && isOver(mock.deadline, now)) await this.catchUp(mock.id, now)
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
    const has = (each: MockSection) => mock.formTasks.some(({ part }) => sectionOf(part) === each)
    let next = nextSection(section)
    while (next && !has(next)) next = nextSection(next)
    const recordings = next === 'hoeren' ? await this.audio.lengths() : new Map<number, number>()
    const sectionEnd: SectionEnd = next
      ? { at, deadline: new Date(at.getTime() + sectionMs(next, mock.formTasks, recordings, this.clock.factor)), kind: 'next', section: next }
      : { at, grade: (answers) => gradeWritten(tasks, answers, mock.formTasks), kind: 'closed' }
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
    const numbered = this.itemsOf(tasks, section, mock.formTasks)
    const shown = tasks.filter(({ task }) => sectionOf(task.part) === section).map(({ task }) => toMockTask(task, numbered))
    const kept = { answeredAt: mock.answeredAt, answers: mock.answers }
    if (section === 'lesen') return { ...base, ...kept, section, tasks: shown }
    const run = hoerenRun(shown, await this.audio.lengths(), this.clock.factor)
    return { ...base, ...kept, played: mock.played, run, section, tasks: shown }
  }

  private async formOf(mock: StoredMock): Promise<{ number: number; title: string }> {
    return (mock.form === null ? undefined : (await this.formsOf([mock])).get(mock.form)) ?? { number: 0, title: '' }
  }

  private async schreibenOf(mock: StoredMock): Promise<SchreibenScore> {
    const letter = await this.letters.findOfMock(mock.id)
    if (letter?.state === 'done' && letter.verdict) return { byAi: !('tooShort' in letter.verdict), kind: 'graded', points: gradeOf(letter.verdict).points }
    if (mock.schreiben !== null) return { kind: 'typed', points: mock.schreiben }
    const hasSchreiben = mock.formTasks.some(({ part }) => part === 'schreiben')
    // On paper the letter is on paper too.
    if (mock.onPaper && hasSchreiben) return { kind: 'open', why: 'paper' }
    if (!letter) return hasSchreiben ? { kind: 'not-written' } : { kind: 'none' }
    if (letter.state === 'waiting' || letter.state === 'running' || letter.state === 'draft') return { kind: 'grading' }
    return { kind: 'open', why: letter.failure === 'not-allowed' || letter.failure === 'no-consent' ? 'no-ai' : 'failed' }
  }

  /**
   * The result of a closed mock. `withheld`: another mock of its form is open, so it has no items and no model letter;
   * they come back when that one closes (#151, fix 6).
   */
  private async result(mock: StoredMock, form: { number: number; title: string }, { withheld = false } = {}): Promise<MockResultView | null> {
    const tasks = await this.tasksOf(mock)
    const byId = new Map(tasks.map((task) => [task.task.id, task]))
    const numbered = numberedItems(mock.formTasks)
    const items = numbered.flatMap(({ index, number, task: id }) => {
      const task = byId.get(id)
      // A task or an item taken back since: its number stays empty.
      if (withheld || !task?.task.items[index]) return []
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
    const schreiben = await this.schreibenOf(mock)
    const hasSchreiben = mock.formTasks.some(({ part }) => part === 'schreiben')
    const points = {
      'hoeren-lesen': mock.hoerenLesen,
      hoerenLesenMax: numbered.length,
      schreiben: !hasSchreiben ? null : schreiben.kind === 'graded' || schreiben.kind === 'typed' ? schreiben.points : schreiben.kind === 'not-written' ? 0 : null,
      sprechen: mock.sprechen,
    }
    const isWhole = isWholeForm(mock.formTasks)
    const letter = letterRow && letterTask ? letterOf(letterRow, letterTask) : null
    return {
      alone: await this.aloneOf(mock),
      attemptNumber: mock.attemptNumber,
      day: mock.day,
      form,
      hasSprechen: mock.formTasks.some(({ part }) => isSpeakingPart(part)),
      id: mock.id,
      isWhole,
      items,
      // Its task is one of the open form's too.
      letter: withheld ? null : letter,
      points,
      result: isWhole ? paperResult({ 'hoeren-lesen': points['hoeren-lesen'], schreiben: points.schreiben, sprechen: points.sprechen }) : null,
      schreiben,
      sprechen: mock.sprechen,
      withheld,
    }
  }
}

/** Points of an area that a person may give: from 0 to its most, in its steps; null takes them back. */
function isAreaPoints(area: 'schreiben' | 'sprechen', points: unknown): points is null | number {
  const { max, step } = levelAreaPoints[area]
  return points === null || (typeof points === 'number' && points >= 0 && points <= max && Number.isInteger(points / step))
}

/**
 * Hören and Lesen: each item right or not, by its number from `formTasks`, and the points, one for each right item. An
 * item whose task was taken back since can not be right.
 */
function gradeWritten(tasks: readonly ExamTaskWithAnswers[], answers: GivenAnswers, formTasks: readonly FormTask[]): { points: number; results: ItemResults } {
  const byId = new Map(tasks.map((task) => [task.task.id, task]))
  const results = Object.fromEntries(
    numberedItems(formTasks).map(({ index, number, task }) => {
      const found = byId.get(task)
      return [number, found !== undefined && index < found.answers.length && graded([index], found.answers, { [index]: answers[number] ?? null })[index] === true]
    }),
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
  { ai, clock = mockClock(), gradeSoon, payload = getPayloadClient, rehearsal }: { ai?: AiService; clock?: MockClock; gradeSoon?: () => void; payload?: () => Promise<Payload>; rehearsal?: Rehearsal } = {},
): MockService {
  const writer = { accountStatus: 'active' as const, ...learner }
  return new MockService(
    learner,
    new ExamService(payload),
    rehearsal ? new RehearsedMocks(rehearsal, learner, payload) : new PayloadMocks(learner, payload),
    new ExamAudioRepository(payload),
    writingServiceFor(writer, { ai, gradeSoon, payload, rehearsal }),
    rehearsal ? new RehearsedSubmissions(rehearsal, learner, payload) : new SubmissionRepository(learner, payload),
    clock,
    new SpeakingTaskRepository(payload),
    new SpokenAnswerRepository(learner, payload),
  )
}
