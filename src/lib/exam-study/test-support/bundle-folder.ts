import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { FakeProvider } from '@/lib/ai/fake/adapter'
import { examplePhrases } from './example-letter'

const example = path.resolve(import.meta.dirname, '../../exam-import/example')

/** A small bundle in a folder of its own: one writing task (the invented example) and the invented exam phrases. */
export function bundleFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'vashabid-study-'))
  mkdirSync(path.join(folder, 'tasks'))
  mkdirSync(path.join(folder, 'phrases'))
  copyFileSync(path.join(example, 'tasks/beispiel-schreiben.json'), path.join(folder, 'tasks/beispiel-schreiben.json'))
  writeFileSync(path.join(folder, 'phrases/phrases.json'), JSON.stringify(examplePhrases))
  return folder
}

/** The letters of the study folder; what a rewrite keeps is in `.rewrites`. */
export const studyFiles = (folder: string): string[] => readdirSync(path.join(folder, 'study')).filter((name) => name.endsWith('.json')).sort()
export const readStudy = (folder: string, name: string) => JSON.parse(readFileSync(path.join(folder, 'study', name), 'utf8'))

/** A fake provider that answers what the test queues, in order, and keeps every request it was sent. */
export function scriptedProvider() {
  const provider = new FakeProvider()
  const answers: { outcome?: 'answered' | 'busy' | 'cut-off' | 'refused'; text?: string }[] = []
  const requests: NonNullable<FakeProvider['last']>[] = []
  const script = { answers, fallback: undefined as string | undefined, provider, requests }
  Object.defineProperty(provider, 'next', { get: () => ({ outcome: 'answered', ...(answers.length > 0 ? answers.shift() : { text: script.fallback }) }) })
  const prepare = provider.prepare.bind(provider)
  provider.prepare = (request) => {
    const prepared = prepare(request)
    return { ...prepared, send: (signal) => (requests.push(request), prepared.send(signal)) }
  }
  return script
}

/** The report of the gate, at the root of the bundle. */
export const readReport = (folder: string) => JSON.parse(readFileSync(path.join(folder, 'study-report.json'), 'utf8'))
