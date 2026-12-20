import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { examTopics } from '@/features/exam/parts'
import type { StudyLetter } from '@/features/exam/study-types'
import { readExamBundle } from '@/lib/exam-import/bundle'
import type { ExamPhraseFile } from '@/lib/exam-import/schema'
import { readExamWordList } from '@/lib/exam-word-list/list-file'
import { storedLetterSchema } from './schemas'

/** What a command knows of the bundle folder: the writing tasks and exam phrases it holds, and the study letters that are there. */
export interface Folder {
  directory: string
  letters: StudyLetter[]
  /** The files of the study folder that can't be read, by name and why. */
  problems: string[]
  /** What is odd but does not stop a command. */
  warnings: string[]
  phrases: ExamPhraseFile[]
  /** The situations of the writing tasks of the bundle. */
  tasks: { points: readonly string[]; situation: string }[]
}

const STUDY = 'study'

export function readFolder(directory: string): Folder {
  const bundle = readExamBundle(directory)
  const letters: StudyLetter[] = []
  const problems: string[] = []
  const warnings: string[] = []
  const root = path.join(directory, STUDY)
  const names = existsSync(root) ? readdirSync(root).filter((name) => name.endsWith('.json')).sort() : []
  for (const name of names) {
    if (name === 'report.json') {
      warnings.push(`${STUDY}/report.json is a report of an earlier version and is skipped: the report is now at the root of the bundle, study-report.json`)
      continue
    }
    try {
      const parsed = storedLetterSchema.safeParse(JSON.parse(readFileSync(path.join(root, name), 'utf8')))
      if (parsed.success && `${parsed.data.key}.json` !== name) problems.push(`${STUDY}/${name}: the key "${parsed.data.key}" must be the name of the file`)
      else if (parsed.success) letters.push(parsed.data as StudyLetter)
      else problems.push(`${STUDY}/${name}: ${parsed.error.issues[0].path.join('.')} ${parsed.error.issues[0].message}`)
    } catch {
      problems.push(`${STUDY}/${name}: is not JSON`)
    }
  }
  const tasks = bundle.tasks.flatMap((task) => (task.part === 'schreiben' && 'situation' in task && task.situation ? [{ points: 'points' in task ? (task.points as string[]) : [], situation: task.situation }] : []))
  return { directory, letters: letters.sort((a, b) => a.order - b.order), phrases: bundle.phrases, problems, tasks, warnings }
}

export function writeLetter(directory: string, letter: StudyLetter): void {
  mkdirSync(path.join(directory, STUDY), { recursive: true })
  writeFileSync(path.join(directory, STUDY, `${letter.key}.json`), `${JSON.stringify(letter, null, 2)}\n`)
}

/** The words of the exam word list for a topic, where a list was given. */
export function topicWords(file: string | undefined, topic: keyof typeof examTopics, limit = 80): string[] {
  if (!file) return []
  return readExamWordList(file)
    .entries.filter((entry) => entry.topics.includes(topic))
    .slice(0, limit)
    .map((entry) => entry.lemma)
}
