import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { examPartKeys, examParts, practicePool, type ExamPart } from '@/features/exam/parts'
import { imageTypeOf, maxImageBytes } from '../../../collections/media/image-files'
import { checkExamForm, checkExamTask, type ExamFormFile, type ExamTaskFile, type Problem } from './schema'
import { contentWarnings } from './warnings'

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
  findings: Finding[]
  forms: ExamFormFile[]
  tasks: ExamTaskFile[]
}

/** The JSON files of one folder of the bundle, subfolders included, by name. */
function jsonFiles(directory: string, folder: string): string[] {
  if (!existsSync(path.join(directory, folder))) return []
  return readdirSync(path.join(directory, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .sort()
}

/** Reads the folder and checks every file on its own and all of them together. Needs no database. */
export function readExamBundle(directory: string): ExamBundle {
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
    for (const file of jsonFiles(directory, folder)) {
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

  const tasks = read('tasks', checkExamTask)
  const forms = read('forms', checkExamForm)
  if (tasks.files.size === 0 && findings.length === 0) error('tasks', 'holds no exam tasks')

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

  const readable = [...tasks.values.values()]
  for (const { key, ...warning } of contentWarnings(readable)) {
    findings.push({ file: 'tasks', ...warning, ...(key ? { file: tasks.files.get(key)!, task: key } : {}), severity: 'warning' })
  }
  return { directory, findings, forms: [...forms.values.values()], tasks: readable }
}

function photoProblem(directory: string, file: string): null | string {
  const picture = path.join(directory, file)
  if (!existsSync(picture)) return 'does not exist'
  const bytes = readFileSync(picture)
  if (!imageTypeOf(bytes)) return 'is not a JPEG, PNG, WebP or AVIF picture'
  return bytes.length > maxImageBytes ? 'is larger than 5 MB' : null
}

/** The findings as the commands print them: per file, errors before warnings, then how many. */
export function formatFindings({ findings, forms, tasks }: ExamBundle): string {
  const lines: string[] = []
  const bySeverity = [...findings].sort((a, b) => a.severity.localeCompare(b.severity))
  for (const file of [...new Set(findings.map((finding) => finding.file))].sort()) {
    lines.push(file)
    for (const finding of bySeverity.filter((candidate) => candidate.file === file)) {
      lines.push(`  ${finding.severity}: ${finding.field ? `${finding.field} ` : ''}${finding.message}`)
    }
  }
  const count = (severity: Finding['severity']) => findings.filter((finding) => finding.severity === severity).length
  lines.push(
    `${tasks.length} exam tasks and ${forms.length} exam forms read: ${count('error')} errors, ${count('warning')} warnings.`,
  )
  return lines.join('\n')
}

export const hasErrors = ({ findings }: ExamBundle): boolean => findings.some(({ severity }) => severity === 'error')
