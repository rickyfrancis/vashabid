import 'server-only'

import type { ExamTask } from '@payload-types'
import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { examPartKeys, examParts, type ExamPart } from './parts'
import { ExamRepository, type ExamTaskWithoutAnswers } from './repository'
import type { ExamFormResult, ExamPhotoView, ExamTaskView, ExamTaskWithAnswers } from './types'

const textsOf = (rows: { text: string }[] | null | undefined) => (rows ?? []).map(({ text }) => text)

function toPhoto(photo: ExamTask['photo']): ExamPhotoView | null {
  if (!photo || typeof photo !== 'object' || !photo.url) return null
  const { attribution, licenseName, licenseUrl, sourceUrl } = photo.source ?? {}
  return {
    alt: photo.alt,
    credit: {
      attribution: attribution ?? null,
      licenseName: licenseName ?? null,
      licenseUrl: licenseUrl ?? null,
      sourceUrl: sourceUrl ?? null,
    },
    url: photo.url,
  }
}

/** Field by field, so that nothing a stored task gains later slips through. */
function toView(task: ExamTaskWithoutAnswers): ExamTaskView {
  return {
    exampleAnswer: task.example?.answer ?? null,
    id: task.id,
    items: (task.items ?? []).map(({ options, prompt, type }) => ({ options: textsOf(options), prompt: prompt ?? null, type })),
    level: task.level,
    part: task.part,
    photo: toPhoto(task.photo),
    points: textsOf(task.points),
    pool: task.pool,
    situation: task.situation ?? null,
    statements: textsOf(task.statements),
    texts: (task.texts ?? []).map(({ body, heading }) => ({ body, heading: heading ?? null })),
    topic: task.topic,
  }
}

function toViewWithAnswers(task: ExamTask): ExamTaskWithAnswers {
  const items = task.items ?? []
  const { english, german } = task.explanation ?? {}
  const { place, speakers, turns } = task.transcript ?? {}
  return {
    answers: items.map(({ answer }) => answer),
    exampleSpeaker: task.example?.speaker ?? null,
    explanation: english && german ? { english, german } : null,
    explanations: items.map(({ explanation }) => ({ english: explanation.english, german: explanation.german })),
    grammarTopics: items.map(({ grammarTopic }) => grammarTopic ?? null),
    itemSpeakers: items.map(({ speaker }) => speaker ?? null),
    key: task.importKey ?? null,
    modelAnswer: task.modelAnswer ?? null,
    script: (task.script ?? []).map(({ role, stage, text }) => ({ role, stage, text })),
    task: toView(task),
    title: task.title,
    transcript: turns?.length
      ? {
          place: place ?? null,
          speakers: (speakers ?? []).map(({ ageGroup, gender, key, name }) => ({ ageGroup, gender, key, name })),
          turns: turns.map(({ speaker, text }) => ({ speaker, text })),
        }
      : null,
  }
}

/** The exam content for the site. Who may ask is for the page or action that calls it. */
export class ExamService {
  private readonly repository: ExamRepository

  constructor(payload?: () => Promise<Payload>, exam?: ExamKey) {
    this.repository = new ExamRepository(payload, exam)
  }

  /** The normal way to read a task: without right answers, explanations and transcript. Null when there is none. */
  async getTask(id: number): Promise<ExamTaskView | null> {
    const [task] = await this.repository.findTasks([id])
    return task ? toView(task) : null
  }

  /**
   * The task with its right answers, explanations, transcript and script.
   * For grading on the server, and for a learner who has answered: never
   * hand the result to a page before that. `retired`: also one that is given
   * to nobody new any more, for a learner who has begun it.
   */
  async getTaskWithAnswers(id: number, options: { retired?: boolean } = {}): Promise<ExamTaskWithAnswers | null> {
    const task = await this.repository.findTaskWithAnswers(id, options)
    return task ? toViewWithAnswers(task) : null
  }

  /** Several tasks with everything, in the order asked; one that can't be had is left out. For the server's own work. */
  async getTasksWithAnswers(ids: readonly number[], options: { retired?: boolean } = {}): Promise<ExamTaskWithAnswers[]> {
    const found = new Map((await this.repository.findTasksWithAnswers(ids, options)).map((task) => [task.id, toViewWithAnswers(task)]))
    return ids.flatMap((id) => found.get(id) ?? [])
  }

  /** The practice exams learners may be given, by number: without their tasks. */
  async listForms(): Promise<{ number: number; title: string }[]> {
    return (await this.repository.findForms()).map(({ number, title }) => ({ number, title }))
  }

  /** The number and title of forms by their ids, also of forms no longer given: for past attempts (#151). */
  async formsByIds(ids: readonly number[]): Promise<Map<number, { number: number; title: string }>> {
    const found = await this.repository.findFormsByIds([...new Set(ids)])
    return new Map(found.map(({ id, number, title }) => [id, { number, title }]))
  }

  /**
   * A whole practice exam by its number, its tasks in exam order and without answers; null for no such exam. `excerpt`:
   * a form that lacks parts but has every task it names comes with its tasks too, for tests of a shorter exam.
   */
  async getForm(number: number, { excerpt = false } = {}): Promise<ExamFormResult | null> {
    const form = await this.repository.findForm(number)
    if (!form) return null
    const ids = form.tasks.map((task) => (typeof task === 'object' ? task.id : task))
    const found = new Map((await this.repository.findTasks(ids)).map((task) => [task.id, toView(task)]))
    const tasks = ids.flatMap((id) => found.get(id) ?? [])
    const view = { id: form.id, number: form.number, tasks, title: form.title }
    // Counted per part too: a deleted task is gone from the form's own list.
    const isWhole = (key: ExamPart) => tasks.filter(({ part }) => part === key).length === examParts[key].tasksPerForm
    if (tasks.length === ids.length && examPartKeys.every(isWhole)) return { form: view, kind: 'whole' }
    return excerpt && tasks.length === ids.length && tasks.length > 0 ? { form: view, kind: 'excerpt' } : { kind: 'incomplete' }
  }
}
