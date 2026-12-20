import { createHash } from 'node:crypto'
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
  /** The hash of each letter's file, by key. */
  hashes: Record<string, string>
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
  const hashes: Record<string, string> = {}
  const root = path.join(directory, STUDY)
  const names = existsSync(root) ? readdirSync(root).filter((name) => name.endsWith('.json')).sort() : []
  for (const name of names) {
    if (name === 'report.json') {
      warnings.push(`${STUDY}/report.json is a report of an earlier version and is skipped: the report is now at the root of the bundle, study-report.json`)
      continue
    }
    try {
      const file = readFileSync(path.join(root, name), 'utf8')
      const parsed = storedLetterSchema.safeParse(JSON.parse(file))
      if (parsed.success && `${parsed.data.key}.json` !== name) problems.push(`${STUDY}/${name}: the key "${parsed.data.key}" must be the name of the file`)
      else if (parsed.success) {
        letters.push(parsed.data as StudyLetter)
        hashes[parsed.data.key] = hashOf(file)
      }
      else problems.push(`${STUDY}/${name}: ${parsed.error.issues[0].path.join('.')} ${parsed.error.issues[0].message}`)
    } catch {
      problems.push(`${STUDY}/${name}: is not JSON`)
    }
  }
  const tasks = bundle.tasks.flatMap((task) => (task.part === 'schreiben' && 'situation' in task && task.situation ? [{ points: 'points' in task ? (task.points as string[]) : [], situation: task.situation }] : []))
  return { directory, hashes, letters: letters.sort((a, b) => a.order - b.order), phrases: bundle.phrases, problems, tasks, warnings }
}

export const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex')
const textOf = (letter: StudyLetter) => `${JSON.stringify(letter, null, 2)}\n`

/** Writes the file of a letter; its hash is that of the text written. */
export function writeLetter(directory: string, letter: StudyLetter): string {
  mkdirSync(path.join(directory, STUDY), { recursive: true })
  writeFileSync(path.join(directory, STUDY, `${letter.key}.json`), textOf(letter))
  return hashOf(textOf(letter))
}

/** A rewrite of a letter that has not passed: kept beside the letters, where nothing reads it as one. */
export function writeRewrite(directory: string, letter: StudyLetter, round: number): void {
  const folder = path.join(directory, STUDY, '.rewrites')
  mkdirSync(folder, { recursive: true })
  writeFileSync(path.join(folder, `${letter.key}.${round}.json`), textOf(letter))
}

/** The rewrite with the audio of the letter it replaces, for the sentences that say the same. */
export function keepAudio(original: StudyLetter, rewrite: StudyLetter): StudyLetter {
  const audio = new Map(allOf(original).flatMap(({ audio, german, id }) => (audio ? [[id, { audio, german }] as const] : [])))
  const keep = <T extends { audio?: string; german: string; id: string }>(sentence: T): T => {
    const old = audio.get(sentence.id)
    return old && old.german === sentence.german ? { ...sentence, audio: old.audio } : sentence
  }
  return {
    ...rewrite,
    closing: rewrite.closing.map(keep),
    greeting: keep(rewrite.greeting),
    opening: rewrite.opening.map(keep),
    sections: rewrite.sections.map((section) => ({ ...section, a2: section.a2.map(keep), sentences: section.sentences.map(keep) })),
    signOff: keep(rewrite.signOff),
  }
}

const allOf = (letter: StudyLetter) => [letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ a2, sentences }) => [...sentences, ...a2]), ...letter.closing, letter.signOff]

/** The words of the exam word list for a topic, where a list was given. */
export function topicWords(file: string | undefined, topic: keyof typeof examTopics, limit = 80): string[] {
  if (!file) return []
  return readExamWordList(file)
    .entries.filter((entry) => entry.topics.includes(topic))
    .slice(0, limit)
    .map((entry) => entry.lemma)
}
