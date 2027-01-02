import type { ImportedCollection } from '../worter-import/imported-collection'
import type { ExamFormFile, ExamPhraseFile, StoredExamTask } from './schema'
import type { StrategyPageFile, StudyLetterFile } from './study-schema'

/**
 * How an exam task and an exam form are stored, and how they take part in
 * the re-import rules (ADR 0001). A task's stored fields read back as its
 * file: the fingerprint covers that, and the checker's rules apply to it.
 */

type Data = Record<string, unknown>

export interface ExamTaskRow {
  importKey: string
  task: StoredExamTask
}

export interface ExamFormRow {
  form: ExamFormFile
  importKey: string
}

const rows = (value: unknown): Data[] => (Array.isArray(value) ? (value as Data[]) : [])
const group = (value: unknown): Data => (value !== null && typeof value === 'object' ? (value as Data) : {})
const relationID = (value: unknown) => (value !== null && typeof value === 'object' ? (value as Data).id : value)
const textRows = (value: unknown) => ((value as string[] | undefined) ?? []).map((text) => ({ text }))

/** Every field a task can have: the ones its part doesn't have are emptied, so an update leaves nothing behind. */
function taskFields(task: StoredExamTask) {
  const given = task as Data
  const transcript = group(given.transcript)
  const example = group(given.example)
  const explanation = group(given.explanation)
  return {
    example: { answer: example.answer ?? null, speaker: example.speaker ?? null },
    explanation: { english: explanation.english ?? null, german: explanation.german ?? null },
    items: rows(given.items).map((item) => ({
      answer: item.answer,
      explanation: item.explanation,
      grammarTopic: item.grammarTopic ?? null,
      options: textRows(item.options),
      prompt: item.prompt ?? null,
      speaker: item.speaker ?? null,
      type: item.type,
    })),
    level: task.level,
    modelAnswer: given.modelAnswer ?? null,
    part: task.part,
    photo: given.photo ?? null,
    points: textRows(given.points),
    pool: task.pool,
    script: rows(given.script).map(({ role, stage, text }) => ({ role, stage, text })),
    situation: given.situation ?? null,
    statements: textRows(given.statements),
    texts: rows(given.texts).map(({ body, heading }) => ({ body, heading: heading ?? null })),
    title: task.title,
    topic: task.topic,
    topicIdea: given.topicIdea ?? null,
    transcript: {
      place: transcript.place ?? null,
      speakers: rows(transcript.speakers).map(({ ageGroup, gender, key, name }) => ({ ageGroup, gender, key, name })),
      turns: rows(transcript.turns).map(({ speaker, text }) => ({ speaker, text })),
    },
  }
}

/** The fields that hold something; undefined for none at all. */
function filled(value: Data): Data | undefined {
  const entries = Object.entries(value).filter(
    ([, entry]) => entry !== undefined && entry !== null && entry !== '' && !(Array.isArray(entry) && entry.length === 0),
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

const pick = (source: Data, ...keys: string[]) => Object.fromEntries(keys.map((key) => [key, source[key]]))
const texts = (value: unknown) => rows(value).map(({ text }) => text)

/** A stored task as its file would hold it, with the id of its photo; what the part doesn't have stays visible. */
export function taskOfDocument(source: Data): Data {
  const transcript = group(source.transcript)
  return (
    filled({
      ...pick(source, 'level', 'modelAnswer', 'part', 'pool', 'situation', 'title', 'topic', 'topicIdea'),
      example: filled(pick(group(source.example), 'answer', 'speaker')),
      explanation: filled(pick(group(source.explanation), 'english', 'german')),
      items: rows(source.items).map((item) =>
        filled({
          ...pick(item, 'answer', 'grammarTopic', 'prompt', 'speaker', 'type'),
          explanation: filled(pick(group(item.explanation), 'english', 'german')),
          options: texts(item.options),
        }),
      ),
      photo: relationID(source.photo),
      points: texts(source.points),
      script: rows(source.script).map((line) => filled(pick(line, 'role', 'stage', 'text'))),
      statements: texts(source.statements),
      texts: rows(source.texts).map((text) => filled(pick(text, 'body', 'heading'))),
      transcript: filled({
        place: transcript.place,
        speakers: rows(transcript.speakers).map((speaker) => filled(pick(speaker, 'ageGroup', 'gender', 'key', 'name'))),
        turns: rows(transcript.turns).map((turn) => filled(pick(turn, 'speaker', 'text'))),
      }),
    }) ?? {}
  )
}

const title = (doc: Data) => String(doc.title ?? '')
// Published as reviewed, like Wörter's content (ADR 0005, 0008).
const created = (importKey: string) => ({ _status: 'published', importKey, lifecycleStatus: 'active' })

export const importedExamTasks: ImportedCollection<ExamTaskRow> = {
  collection: 'exam-tasks',
  createData: ({ importKey, task }) => ({ ...taskFields(task), ...created(importKey) }),
  importedValues: taskOfDocument,
  title,
  updateData: ({ task }) => taskFields(task),
}

/** The tasks of a form as the ids of the tasks loaded before it. */
const formFields: ImportedCollection<ExamFormRow>['updateData'] = ({ form }, references) => ({
  number: Number(form.key.replace('form-', '')),
  tasks: form.tasks.map((key) => {
    const id = references['exam-tasks']?.get(key)
    if (id === undefined) throw new Error(`${form.key}: the exam task ${key} is not stored`)
    return id
  }),
  title: form.title,
})

export const importedExamForms: ImportedCollection<ExamFormRow> = {
  collection: 'exam-forms',
  createData: (row, references) => ({ ...formFields(row, references), ...created(row.importKey) }),
  importedValues: (source) => ({
    number: source.number ?? null,
    tasks: Array.isArray(source.tasks) ? source.tasks.map(relationID) : [],
    title: source.title ?? null,
  }),
  title,
  updateData: formFields,
}

export interface ExamPhraseRow {
  importKey: string
  phrase: ExamPhraseFile
}

const phraseFields = ({ phrase: { english, example, german, purpose, register } }: ExamPhraseRow) => ({ english, example, german, purpose, register })

/** An exam phrase (#147): its fields as the bundle has them, its key apart. */
export const importedExamPhrases: ImportedCollection<ExamPhraseRow> = {
  collection: 'exam-phrases',
  createData: (row) => ({ ...phraseFields(row), ...created(row.importKey) }),
  importedValues: (source) => pick(source, 'english', 'example', 'german', 'purpose', 'register'),
  title: (doc) => String(doc.german ?? ''),
  updateData: phraseFields,
}

export interface StudyLetterRow {
  importKey: string
  letter: StudyLetterFile
}

/**
 * The stored fields of a study letter (#193): the letter's structured parts stay JSON, as the file has them, so the
 * admin shows them as they are written; the four points are rows, like a task's.
 */
function letterFields({ letter }: StudyLetterRow) {
  return {
    closing: letter.closing,
    criteria: letter.criteria,
    greeting: letter.greeting,
    opening: letter.opening,
    order: letter.order,
    phraseTable: letter.phraseTable,
    points: textRows(letter.points),
    register: letter.register,
    sections: letter.sections,
    signature: letter.signature,
    signOff: letter.signOff,
    situation: letter.situation,
    title: letter.title,
    topic: letter.topic,
    topicIdea: letter.topicIdea ?? null,
  }
}

/** A stored study letter as its file would hold it, without the key. */
export const studyLetterOfDocument = (source: Data): Data => ({
  ...pick(source, 'closing', 'criteria', 'greeting', 'opening', 'order', 'phraseTable', 'register', 'sections', 'signature', 'signOff', 'situation', 'title', 'topic'),
  ...filled(pick(source, 'topicIdea')),
  points: texts(source.points),
})

export const importedExamStudyLetters: ImportedCollection<StudyLetterRow> = {
  collection: 'exam-study-letters',
  createData: (row) => ({ ...letterFields(row), ...created(row.importKey) }),
  importedValues: (source) => studyLetterOfDocument(source),
  title,
  updateData: letterFields,
}

export interface StrategyPageRow {
  importKey: string
  page: StrategyPageFile
}

const pageFields = ({ page: { body, language, order, page, part, title } }: StrategyPageRow) => ({ body, language, order: order ?? null, page: page ?? null, part, title })

/** A stored strategy page as its file would hold it: what only a further page has (#282) is left out of the main one. */
export const strategyPageOfDocument = (source: Data): Data => ({ ...pick(source, 'body', 'language', 'part', 'title'), ...filled(pick(source, 'order', 'page')) })

/** A strategy page (#193): one per part, page (#282) and language, its key `schreiben.en` or `schreiben.<page>.en`. */
export const importedExamStrategyPages: ImportedCollection<StrategyPageRow> = {
  collection: 'exam-strategy-pages',
  createData: (row) => ({ ...pageFields(row), ...created(row.importKey) }),
  importedValues: strategyPageOfDocument,
  title,
  updateData: pageFields,
}
