// @vitest-environment node
import { existsSync, readFileSync, rmSync } from 'node:fs'

import { afterEach, beforeEach, expect, test } from 'vitest'

import type { StudyLetter } from '@/features/exam/study-types'
import { runStudyCommand } from './command'
import { studyPlans } from './settings'
import { writeLetter } from './study-folder'
import { bundleFolder, readReport, readStudy, scriptedProvider, studyFiles } from './test-support/bundle-folder'
import { exampleDraft, exampleLetter } from './test-support/example-letter'

let folder: string
let script: ReturnType<typeof scriptedProvider>
beforeEach(() => {
  folder = bundleFolder()
  script = scriptedProvider()
  writeLetter(folder, exampleLetter)
})
afterEach(() => rmSync(folder, { recursive: true }))

const quoteOf = 'Sehr geehrte Frau Dr. Arnold'
/** The verdict for these levels of task, communication, correctness and vocabulary. */
function verdict(task: string, others = 'B1-good', correctness = others) {
  const judged = (level: string) => ({ level, quotes: [quoteOf], reason: { english: `Why ${level}.`, german: 'Warum.' } })
  return JSON.stringify({ aboutTask: true, communication: judged(others), correctness: judged(correctness), corrections: [], task: judged(task), vocabulary: judged(others) })
}
// A letter's eight grades, in the order the gate asks: B1 ×3, A2 ×3, variants at their first and second option.
const good = () => [verdict('B1-good'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text }))
const a2 = (times: number) => Array.from({ length: times }, () => verdict('A2', 'A2'))
const another = (key: string): StudyLetter => ({ ...exampleLetter, key, order: 2, title: key, situation: 'Eine andere Aufgabe.' })

async function run(...args: string[]) {
  const lines: string[] = []
  const code = await runStudyCommand('verify', [folder, ...args], { plans: studyPlans({}), print: (line) => lines.push(line), provider: script.provider })
  return { code, output: lines.join('\n') }
}


test('says the highest cost of the grading and sends and writes nothing before --yes', async () => {
  const { code, output } = await run()
  expect(code).toBe(0)
  expect(output).toMatch(/^Grading: 1 letter, 8 grades, at most 16 requests and \$\d+\.\d\d\./m)
  expect(output).toMatch(/^Together at most \$\d+\.\d\d;/m)
  expect(output).not.toContain('Rewriting')
  expect(script.requests).toEqual([])
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
})

test('says the cost of rewriting too with --rewrite', async () => {
  expect((await run('--rewrite')).output).toMatch(/^Rewriting \(--rewrite\), if every letter fails every time: at most \$\d+\.\d\d\./m)
})

test('grades the B1 letter three times, the A2 letter three times and each variant letter once, as the site grades, and passes a letter that the gate accepts', async () => {
  script.answers.push(...good())
  const { code, output } = await run('--yes')
  expect(code).toBe(0)
  expect(script.requests).toHaveLength(8)
  // The letters that were graded are the assembled ones: the A2 sentences, then the first and second option of the variants.
  const sent = script.requests.map((request) => JSON.stringify(request))
  expect(sent[0]).toContain('Sie müssen ihn verschieben')
  expect(sent[0]).toContain('Ich hoffe, dass das kein Problem')
  expect(sent[3]).toContain('Ich kann nicht kommen.')
  expect(sent[3]).not.toContain('Ich hoffe, dass')
  expect(sent[6]).toContain('Es tut mir leid, aber ich muss den Termin verschieben')
  expect(sent[7]).toContain('Ich muss den Termin leider verschieben')
  expect(existsSync(`${folder}/study-report.txt`)).toBe(true)
  expect(readFileSync(`${folder}/study-report.txt`, 'utf8')).toContain('arzttermin-verschieben: passed')
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
  expect(output).toContain('arzttermin-verschieben: passed')
  expect(output).toMatch(/B1 letter, run 1: B1, 20 of 20 points \(5 5 5 5\)/)
  expect(output).toContain('1 passed, 0 failed.')
  expect(output).toMatch(/Tokens: [\d,]+ in, [\d,]+ out, 0 from the cache\. Cost: \$\d+\.\d{4}\./)
  const report = readReport(folder)
  expect(report.letters['arzttermin-verschieben']).toMatchObject({ passed: true, replace: false, rewrites: 0 })
  expect(report.letters['arzttermin-verschieben'].runs.b1).toHaveLength(3)
  expect(report.letters['arzttermin-verschieben'].runs.a2[0]).toMatchObject({ level: 'A2', points: 8 })
  // The report has no text of any letter.
  expect(JSON.stringify(report)).not.toContain('Termin')
})

test('fails a letter whose A2 version comes out B1, and names the rule', async () => {
  script.answers.push(...[verdict('B1-good'), verdict('B1-good'), verdict('B1-good'), verdict('B1-good'), ...a2(2), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  const { code, output } = await run('--yes')
  expect(code).toBe(1)
  expect(output).toContain('arzttermin-verschieben: FAILED')
  expect(output).toContain('fails: A2 letter, run 1: level B1, it must be A2')
  expect(output).toContain('0 passed, 1 failed.')
  expect(output).toContain('--rewrite')
  expect(readReport(folder).letters['arzttermin-verschieben']).toMatchObject({ passed: false, replace: false })
})

test('counts an answer that was cut off as no grade, and fails the letter', async () => {
  script.answers.push({ outcome: 'cut-off' }, ...good().slice(1))
  const { code, output } = await run('--yes')
  expect(code).toBe(1)
  expect(output).toContain('B1 letter, run 1: no grade (cut-off)')
})

test('with --rewrite writes a failing letter again with the grader\'s corrections, grades the new one, and keeps its key and order', async () => {
  script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  script.answers.push({ text: JSON.stringify({ ...exampleDraft(), title: 'Etwas ganz anderes', sections: exampleDraft().sections.map((section) => ({ ...section, sentences: section.sentences.map((sentence) => ({ ...sentence, phrases: undefined })) })) }) })
  script.answers.push(...good())
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(0)
  expect(output).toContain('arzttermin-verschieben: passed (after 1 rewrite)')
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
  expect(readStudy(folder, 'arzttermin-verschieben.json')).toMatchObject({ key: 'arzttermin-verschieben', order: 1, title: 'Arzttermin verschieben' })

  // The author is told the rule that was broken and the reason of the grader, and gets the letter that failed.
  const rewrite = JSON.stringify(script.requests[8])
  expect(rewrite).toContain('the task is B1, it must be B1-good')
  expect(rewrite).toContain('Why B1.')
  expect(rewrite).toContain('previous-letter')
})

test('with --rewrite gives up after three rewrites, and says the situation must be replaced', async () => {
  script.fallback = verdict('B1')
  // The letter step answers the same letter each time.
  const letter = JSON.stringify({ ...exampleDraft(), sections: exampleDraft().sections.map((section) => ({ ...section, sentences: section.sentences.map((sentence) => ({ ...sentence, phrases: undefined })) })) })
  for (let round = 0; round < 3; round += 1) script.answers.push(...Array.from({ length: 8 }, () => ({ text: verdict('B1') })), { text: letter })
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(1)
  // 4 gradings of 8 requests and 3 letters.
  expect(script.requests).toHaveLength(35)
  expect(output).toContain('arzttermin-verschieben: FAILED (after 3 rewrites)')
  expect(output).toContain('Replace the situation of: arzttermin-verschieben.')
  expect(readReport(folder).letters['arzttermin-verschieben']).toMatchObject({ replace: true, rewrites: 3 })
})

test('takes the one letter of --only and keeps the report of the others', async () => {
  writeLetter(folder, another('zweiter-brief'))
  script.answers.push(...good(), ...good())
  await run('--yes')
  script.requests.length = 0
  script.answers.push(...good())
  const { output } = await run('--yes', '--only', 'zweiter-brief')
  expect(script.requests).toHaveLength(8)
  expect(output).toContain('zweiter-brief: passed')
  expect(output).not.toContain('arzttermin-verschieben: passed')
  expect(Object.keys(readReport(folder).letters)).toEqual(['arzttermin-verschieben', 'zweiter-brief'])
})

test('stops before a request that would pass --max-usd, and reports what it has', async () => {
  script.answers.push(...good())
  const { code, output } = await run('--yes', '--max-usd', '0.3')
  expect(code).toBe(1)
  expect(output).toContain('Stopped before a request that could pass the limit of $0.30')
  expect(script.requests.length).toBeGreaterThan(0)
  expect(script.requests.length).toBeLessThan(8)
  expect(output).toMatch(/Cost: \$\d+\.\d{4}\./)
})

test('says when there is no study letter, or not that one', async () => {
  expect((await run('--only', 'gibt-es-nicht')).output).toContain('There is no study letter "gibt-es-nicht"')
  rmSync(`${folder}/study`, { recursive: true })
  expect((await run()).output).toContain('There are no study letters')
})

test.each([[[]], [['--count', '3']], [['--wrong']]])('explains itself when asked wrongly: %j', async (args) => {
  const asked = runStudyCommand('verify', args.length === 0 ? [] : [folder, ...args], { plans: studyPlans({}), print: () => {}, provider: script.provider })
  await expect(asked).rejects.toThrow(/pnpm exam:study:verify <folder>/)
})
