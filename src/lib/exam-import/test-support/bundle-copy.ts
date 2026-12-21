import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { examPartKeys, examParts } from '@/features/exam/parts'

type Json = Record<string, unknown>

/** The example bundle in a folder of its own, for a test to change. */
export function bundleCopy() {
  const directory = mkdtempSync(path.join(tmpdir(), 'exam-bundle-'))
  cpSync(path.resolve(import.meta.dirname, '../example'), directory, { recursive: true })
  const write = (file: string, content: string | Json) =>
    writeFileSync(path.join(directory, file), typeof content === 'string' ? content : JSON.stringify(content))
  const read = (file: string) => JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
  return {
    /** Changes a file's JSON in place. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests write what the types forbid
    change: (file: string, edit: (json: any) => void) => {
      const json = read(file)
      edit(json)
      write(file, json)
    },
    directory,
    drop: () => rmSync(directory, { force: true, recursive: true }),
    read,
    /** Adds a whole practice exam, made of the example's tasks: every part with its full number. Returns the tasks' keys. */
    addWholeForm: (number: number): string[] => {
      const form = `form-${number}`
      const tasks = examPartKeys.flatMap((part) =>
        Array.from({ length: examParts[part].tasksPerForm }, (_, index) => {
          const key = `${form}-${part}-${index + 1}`
          write(`tasks/${key}.json`, { ...read(`tasks/beispiel-${part}.json`), key, pool: form })
          return key
        }),
      )
      write(`forms/${form}.json`, { key: form, tasks, title: `Probeprüfung ${number}` })
      return tasks
    },
    /** Takes the audio away: the folder, and the recordings the study letters name. */
    removeAudio: () => {
      rmSync(path.join(directory, 'audio'), { force: true, recursive: true })
      for (const file of readdirSync(path.join(directory, 'study'))) {
        const letter = readFileSync(path.join(directory, 'study', file), 'utf8')
        writeFileSync(path.join(directory, 'study', file), letter.replace(/^\s*"audio": "[^"]*",?\n/gm, ''))
      }
    },
    remove: (file: string) => rmSync(path.join(directory, file), { recursive: true }),
    write,
  }
}
