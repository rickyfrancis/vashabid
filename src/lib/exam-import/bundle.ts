import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { examPartKeys, examParts, practicePool, type ExamPart } from '@/features/exam/parts'
import { examKeys, exams, isExamKey, type ExamKey } from '@/features/exams/registry'
import { imageTypeOf, maxImageBytes } from '../../../collections/media/image-files'
import { audioFindings } from '../exam-audio/check-audio'
import { checkExamForm, checkExamPhrase, checkExamTask, type ExamFormFile, type ExamPhraseFile, type ExamTaskFile, type Problem } from './schema'
import { checkStrategyPage, checkStudyLetter, everySentence, strategyPageKey, type StrategyPageFile, type StudyLetterFile } from './study-schema'
import { contentWarnings, studyWarnings } from './warnings'

/** What the checker found: an error stops the import, a warning does not. */
export interface Finding extends Partial<Problem> {
  /** Relative to the folder. */
  file: string
  message: string
  severity: 'error' | 'warning'
  /** The task's (or form's) key, where it can be read. */
  task?: string
}

/** An exam bundle as read from its folder; only worth importing without errors. */
export interface ExamBundle {
  directory: string
  /** The exam the bundle's content is for (#214). */
  exam: ExamKey
  findings: Finding[]
  forms: ExamFormFile[]
  /** The exam phrases (#147), in the order of their files. */
  phrases: ExamPhraseFile[]
  /** The strategy pages (#193), in the order of their files. */
  strategyPages: StrategyPageFile[]
  /** The study letters (#193), in the order of their files. */
  studyLetters: StudyLetterFile[]
  tasks: ExamTaskFile[]
}

/** What the checker may know besides the folder. */
export interface ReadOptions {
  /** The lower-case words of the exam word list: study letters warn of words that are not in it. */
  wordList?: ReadonlySet<string>
}

/**
 * The JSON files of one folder of the bundle, subfolders included, by name.
 * What can't be followed is reported and never just skipped: the import
 * would take its tasks for gone and retire them.
 */
function jsonFiles(directory: string, folder: string, report: (file: string, message: string) => void, extension = '.json'): string[] {
  const root = path.join(directory, folder)
  // `existsSync` follows a link, and one that leads nowhere would look like no folder at all.
  if (!lstatSync(root, { throwIfNoEntry: false })) return []
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    report(folder, 'is not a folder')
    return []
  }
  const entries = readdirSync(root, { recursive: true, withFileTypes: true })
    // What starts with a dot (`.git`, the generator's `.rewrites`) is not content, at any depth.
    .filter((entry) => !hidden(path.relative(root, path.join(entry.parentPath, entry.name))))
    .map((entry) => ({ entry, file: path.relative(directory, path.join(entry.parentPath, entry.name)) }))
    .sort((a, b) => (a.file < b.file ? -1 : 1))
  for (const { entry, file } of entries) {
    if (!entry.isFile() && !entry.isDirectory()) report(file, 'is a link or no regular file: put the file itself here')
  }
  return entries.filter(({ entry }) => entry.isFile() && entry.name.toLowerCase().endsWith(extension)).map(({ file }) => file)
}

const hidden = (relative: string) => relative.split(path.sep).some((part) => part.startsWith('.'))

/** The files of a folder that are not of its kind, subfolders included: they are not read, and the author should know. */
function otherFiles(directory: string, folder: string, extension: string): string[] {
  const root = path.join(directory, folder)
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return []
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !hidden(path.relative(root, path.join(entry.parentPath, entry.name))) && !entry.name.toLowerCase().endsWith(extension))
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
}

/** Reads the folder and checks every file on its own and all of them together. Needs no database. */
export function readExamBundle(directory: string, { wordList }: ReadOptions = {}): ExamBundle {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) {
    throw new Error(`There is no folder ${directory}`)
  }
  const findings: Finding[] = []
  const error = (file: string, message: string, rest: Partial<Finding> = {}) =>
    findings.push({ file, message, ...rest, severity: 'error' })

  /** Every file that can be used, by key; `files` also knows the keys of broken ones. */
  function read<T extends { key: string }>(folder: string, check: (value: unknown) => { problems: Problem[] } | { value: T }) {
    const files = new Map<string, string>()
    const values = new Map<string, T>()
    for (const file of jsonFiles(directory, folder, error)) {
      let json: unknown
      try {
        json = JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
      } catch (cause) {
        error(file, `is not valid JSON: ${(cause as Error).message}`)
        continue
      }
      const key = (json as null | { key?: unknown })?.key
      const task = typeof key === 'string' ? { task: key } : {}
      const result = check(json)
      if ('problems' in result) for (const { field, message } of result.problems) error(file, message, { field, ...task })
      if (typeof key !== 'string') continue
      const first = files.get(key)
      if (first) {
        error(file, `is already the key of ${first}`, { field: 'key', ...task })
        continue
      }
      files.set(key, file)
      if ('value' in result) values.set(key, result.value)
    }
    return { files, values }
  }

  const exam = readExam(directory, error)
  for (const file of strayFiles(directory)) error(file, `is not a file of the bundle: the only one of its kind at the top is ${bundleFile}`)

  const tasks = read('tasks', checkExamTask)
  const forms = read('forms', checkExamForm)
  if (tasks.files.size === 0 && findings.every(({ file }) => !file.startsWith('tasks'))) error('tasks', 'holds no exam tasks')

  for (const [key, task] of tasks.values) {
    const file = tasks.files.get(key)!
    if (task.part === 'sprechen-2') {
      const problem = photoProblem(directory, task.photo.file)
      if (problem) error(file, `${task.photo.file} ${problem}`, { field: 'photo.file', task: key })
    }
    if (task.pool === practicePool) continue
    const form = forms.values.get(task.pool)
    if (!forms.files.has(task.pool)) {
      error(file, `is "${task.pool}", but there is no such form`, { field: 'pool', task: key })
    } else if (form && !form.tasks.includes(key)) {
      error(file, `is "${task.pool}", but that form does not hold the task`, { field: 'pool', task: key })
    }
  }

  for (const [key, form] of forms.values) {
    const file = forms.files.get(key)!
    const problem = (message: string, field = 'tasks') => error(file, message, { field, task: key })
    form.tasks.forEach((taskKey, index) => {
      const pool = tasks.values.get(taskKey)?.pool
      if (!tasks.files.has(taskKey)) problem(`"${taskKey}" is not a task of this folder`, `tasks[${index}]`)
      else if (form.tasks.indexOf(taskKey) < index) problem(`"${taskKey}" is there twice`, `tasks[${index}]`)
      else if (pool && pool !== key) problem(`"${taskKey}" has the pool "${pool}", not "${key}"`, `tasks[${index}]`)
    })

    const parts = form.tasks.map((taskKey) => tasks.values.get(taskKey)?.part)
    // A task that can't be read is reported already, and its part is not known.
    if (!parts.every((part) => part !== undefined)) continue
    for (const part of new Set(parts)) {
      const { tasksPerForm } = examParts[part]
      const held = parts.filter((other) => other === part).length
      if (held !== tasksPerForm) problem(`must hold ${tasksPerForm} tasks of ${part}, holds ${held}`)
    }
    const position = (part: ExamPart) => examPartKeys.indexOf(part)
    const misplaced = parts.findIndex((part, index) => index > 0 && position(part) < position(parts[index - 1]))
    if (misplaced > 0) problem(`must be in exam order: ${parts[misplaced]} comes before ${parts[misplaced - 1]}`)
    const missing = examPartKeys.filter((part) => !parts.includes(part))
    if (missing.length > 0) {
      findings.push({ field: 'tasks', file, message: `has no tasks of ${missing.join(', ')}`, severity: 'warning', task: key })
    }
  }

  const phrases = readPhrases(directory, error)

  const study = read('study', checkStudyLetter)
  const phraseKeys = new Set(phrases.map(({ key }) => key))
  const orders = new Map<number, string>()
  for (const [key, letter] of study.values) {
    const file = study.files.get(key)!
    const first = orders.get(letter.order)
    if (first) error(file, `is already the order of ${first}`, { field: 'order', task: key })
    else orders.set(letter.order, file)
    for (const { field, sentence } of everySentence(letter)) {
      for (const [place, { phrase }] of (sentence.phrases ?? []).entries()) {
        if (phraseKeys.has(phrase)) continue
        error(file, `is not an exam phrase of the bundle: "${phrase}"`, { field: `${field}.phrases[${place}].phrase`, task: key })
      }
    }
  }
  const strategyPages = readStrategyPages(directory, error)
  const unread = [...otherFiles(directory, 'study', '.json'), ...otherFiles(directory, 'strategy', '.md')].sort()
  for (const file of unread) {
    const [folder] = file.split(path.sep)
    findings.push({ file, message: `is not read: only ${folder === 'study' ? '.json' : '.md'} files count in ${folder}/`, severity: 'warning' })
  }

  const readable = [...tasks.values.values()]
  findings.push(...audioFindings(directory, readable, [...study.values].map(([key, letter]) => ({ file: study.files.get(key)!, letter }))))
  for (const { key, ...warning } of contentWarnings(readable)) {
    const file = key ? (tasks.files.get(key) ?? forms.files.get(key)) : undefined
    findings.push({ file: file ?? 'tasks', ...warning, ...(file ? { task: key } : {}), severity: 'warning' })
  }
  const studyLetters = [...study.values.values()]
  for (const { key, ...warning } of studyWarnings(studyLetters, readable, phrases, wordList)) {
    findings.push({ file: study.files.get(key)!, ...warning, severity: 'warning', task: key })
  }
  return { directory, exam, findings, forms: [...forms.values.values()], phrases, strategyPages, studyLetters, tasks: readable }
}

/** What the whole folder says of itself; optional. */
const bundleFile = 'bundle.json'

/** What `pnpm exam:study:verify` writes at the top of the folder (`exam-study/report.ts`). */
const studyReportFile = 'study-report.json'

/** JSON files at the top that nothing reads, such as a misnamed `bundle.json`: its exam would silently not count. */
const strayFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true })
    .map(({ name }) => name)
    .filter((name) => !hidden(name) && name.toLowerCase().endsWith('.json') && name !== bundleFile && name !== studyReportFile)
    .sort()

/**
 * The exam of the bundle (#214): the field `exam` of its `bundle.json`, DTZ B1 where there is none. Anything else in
 * the file is an error: a misspelt field must never make the content of another exam one of DTZ B1.
 */
function readExam(directory: string, error: (file: string, message: string, rest?: Partial<Finding>) => void): ExamKey {
  const fallback: ExamKey = 'dtz-b1'
  const file = path.join(directory, bundleFile)
  if (!lstatSync(file, { throwIfNoEntry: false })) return fallback
  if (!lstatSync(file).isFile()) {
    error(bundleFile, 'is a link or no regular file: put the file itself here')
    return fallback
  }
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch (cause) {
    error(bundleFile, `is not valid JSON: ${(cause as Error).message}`)
    return fallback
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    error(bundleFile, 'must be an object')
    return fallback
  }
  for (const field of Object.keys(json)) {
    if (field !== 'exam') error(bundleFile, `has the unknown field "${field}"`)
  }
  const { exam } = json as { exam?: unknown }
  if (exam === undefined) return fallback
  if (isExamKey(exam)) return exam
  error(bundleFile, `is not an exam of the site: ${JSON.stringify(exam)} (${examKeys.join(', ')})`, { field: 'exam' })
  return fallback
}

/**
 * The phrases of the `phrases/` folder (#147): each file a list of them, each key once in the whole folder. Like a task,
 * a phrase that is no longer there is retired at the next import.
 */
function readPhrases(directory: string, error: (file: string, message: string, rest?: Partial<Finding>) => void): ExamPhraseFile[] {
  const fileOf = new Map<string, string>()
  const phrases: ExamPhraseFile[] = []
  for (const file of jsonFiles(directory, 'phrases', error)) {
    let json: unknown
    try {
      json = JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
    } catch (cause) {
      error(file, `is not valid JSON: ${(cause as Error).message}`)
      continue
    }
    if (!Array.isArray(json)) {
      error(file, 'must be a list of phrases')
      continue
    }
    for (const entry of json) {
      const key = (entry as null | { key?: unknown })?.key
      const task = typeof key === 'string' ? { task: key } : {}
      const result = checkExamPhrase(entry)
      if ('problems' in result) for (const { field, message } of result.problems) error(file, message, { field, ...task })
      if (typeof key !== 'string') continue
      const first = fileOf.get(key)
      if (first) {
        error(file, `is already the key of a phrase in ${first}`, { field: 'key', ...task })
        continue
      }
      fileOf.set(key, file)
      if ('value' in result) phrases.push(result.value)
    }
  }
  return phrases
}

/** The front matter of a strategy page, `name: value` per line, and what follows it. */
function frontMatter(source: string): { body: string; fields: Record<string, string> } | string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(source.replace(/^\uFEFF/, ''))
  if (!match) return 'must start with front matter between --- lines'
  const fields: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '') continue
    const pair = /^([A-Za-z][\w-]*):\s*(.*?)\s*$/.exec(line)
    if (!pair) return `has a front matter line that is no "name: value": ${line}`
    if (Object.hasOwn(fields, pair[1])) return `repeats the front matter key "${pair[1]}"`
    fields[pair[1]] = pair[2].replace(/^(["'])(.*)\1$/, '$2')
  }
  return { body: (match[2] ?? '').replace(/\r\n/g, '\n'), fields }
}

/** The strategy pages of the `strategy/` folder (#193): a Markdown file each, one per part, page (#282) and language. */
function readStrategyPages(directory: string, error: (file: string, message: string, rest?: Partial<Finding>) => void): StrategyPageFile[] {
  const fileOf = new Map<string, string>()
  const pages: StrategyPageFile[] = []
  for (const file of jsonFiles(directory, 'strategy', error, '.md')) {
    const read = frontMatter(readFileSync(path.join(directory, file), 'utf8'))
    if (typeof read === 'string') {
      error(file, read)
      continue
    }
    // Front matter is text; an order is a number.
    const { order } = read.fields
    const result = checkStrategyPage({ ...read.fields, ...(/^\d+$/.test(order ?? '') ? { order: Number(order) } : {}), body: read.body })
    if ('problems' in result) {
      for (const { field, message } of result.problems) error(file, message, { field })
      continue
    }
    const { page, part } = result.value
    const id = strategyPageKey(result.value)
    const expected = `${id}.md`
    if (path.basename(file) !== expected) {
      error(file, `must be named ${expected}, after its part${page ? ', page' : ''} and language`)
      continue
    }
    const first = fileOf.get(id)
    if (first) {
      error(file, `is already the language of the ${page ? `page "${page}" of ${part}` : `${part} page`} in ${first}`, { field: 'language' })
      continue
    }
    fileOf.set(id, file)
    pages.push(result.value)
  }
  return pages
}

function photoProblem(directory: string, file: string): null | string {
  const picture = path.join(directory, file)
  if (!existsSync(picture)) return 'does not exist'
  const bytes = readFileSync(picture)
  if (!imageTypeOf(bytes)) return 'is not a JPEG, PNG, WebP or AVIF picture'
  return bytes.length > maxImageBytes ? 'is larger than 5 MB' : null
}

/** The findings as the commands print them: per file, errors before warnings, then how many. */
export function formatFindings({ exam, findings, forms, phrases, strategyPages, studyLetters, tasks }: ExamBundle): string {
  const lines: string[] = []
  const bySeverity = [...findings].sort((a, b) => a.severity.localeCompare(b.severity))
  for (const file of [...new Set(findings.map((finding) => finding.file))].sort()) {
    lines.push(file)
    for (const finding of bySeverity.filter((candidate) => candidate.file === file)) {
      lines.push(`  ${finding.severity}: ${finding.field ? `${finding.field} ` : ''}${finding.message}`)
    }
  }
  const count = (severity: Finding['severity']) => findings.filter((finding) => finding.severity === severity).length
  lines.push(`Exam: ${exam} (${exams[exam].name}).`)
  lines.push(
    `${tasks.length} exam tasks, ${forms.length} exam forms, ${phrases.length} exam phrases, ${studyLetters.length} study letters and ${strategyPages.length} strategy pages read: ${count('error')} errors, ${count('warning')} warnings.`,
  )
  return lines.join('\n')
}

export const hasErrors = ({ findings }: ExamBundle): boolean => findings.some(({ severity }) => severity === 'error')
