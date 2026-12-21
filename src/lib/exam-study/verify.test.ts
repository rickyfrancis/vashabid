// @vitest-environment node
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import type { StudyLetter } from '@/features/exam/study-types'
import { PATIENCE } from '@/lib/ai/patience'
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
const another = (key: string, order = 2): StudyLetter => ({ ...exampleLetter, key, order, title: key, situation: 'Eine andere Aufgabe.' })

/** A letter that differs from the example, and has no phrase links. */
function rewritten() {
  const draft = exampleDraft()
  draft.opening[0].german = 'ich habe nächsten Dienstag um 10 Uhr einen Termin bei Ihnen.'
  for (const section of draft.sections) for (const sentence of section.sentences) delete sentence.phrases
  return draft
}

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
  expect(sent[6]).toContain('Leider muss ich meinen Termin verlegen')
  expect(sent[7]).toContain('den Termin absagen und neu vereinbaren')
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
  script.answers.push({ text: JSON.stringify(rewritten()) })
  script.answers.push(...good())
  const original = readFileSync(`${folder}/study/arzttermin-verschieben.json`, 'utf8')
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(0)
  expect(output).toContain('arzttermin-verschieben: passed (after 1 rewrite)')
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
  // The rewrite passed, so it replaces the original; both are kept apart from the letters.
  const now = readStudy(folder, 'arzttermin-verschieben.json')
  expect(now).toMatchObject({ key: 'arzttermin-verschieben', order: 1, title: 'Arzttermin verschieben' })
  expect(now.opening[0].german).toContain('um 10 Uhr')
  expect(readFileSync(`${folder}/study/arzttermin-verschieben.json`, 'utf8')).not.toBe(original)
  expect(readdirSync(`${folder}/study/.rewrites`)).toEqual(['arzttermin-verschieben.1.json'])

  // The author is told the rule that was broken and the reason of the grader, and gets the letter that failed.
  const rewrite = JSON.stringify(script.requests[8])
  expect(rewrite).toContain('the task is B1, it must be B1-good')
  expect(rewrite).toContain('Why B1.')
  expect(rewrite).toContain('previous-letter')
})

test('with --rewrite gives up after three rewrites, and says the situation must be replaced', async () => {
  script.fallback = verdict('B1')
  // The letter step answers the same letter each time.
  const letter = JSON.stringify(rewritten())
  const original = readFileSync(`${folder}/study/arzttermin-verschieben.json`, 'utf8')
  for (let round = 0; round < 3; round += 1) script.answers.push(...Array.from({ length: 8 }, () => ({ text: verdict('B1') })), { text: letter })
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(1)
  // 4 gradings of 8 requests and 3 letters.
  expect(script.requests).toHaveLength(35)
  expect(output).toContain('arzttermin-verschieben: FAILED (after 3 rewrites)')
  expect(output).toContain('Replace the situation of: arzttermin-verschieben.')
  expect(readReport(folder).letters['arzttermin-verschieben']).toMatchObject({ replace: true, rewrites: 3 })
  // A letter is never overwritten before it passes: the original stays, the rewrites are beside it.
  expect(readFileSync(`${folder}/study/arzttermin-verschieben.json`, 'utf8')).toBe(original)
  expect(readdirSync(`${folder}/study/.rewrites`).sort()).toEqual(['arzttermin-verschieben.1.json', 'arzttermin-verschieben.2.json', 'arzttermin-verschieben.3.json'])
})

test('keeps the audio of the original in the rewrite that replaces it, where the sentence is the same', async () => {
  const withAudio = structuredClone(exampleLetter)
  withAudio.greeting.audio = 'g.mp3'
  withAudio.opening[0].audio = 'o1.mp3'
  writeLetter(folder, withAudio)
  script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  script.answers.push({ text: JSON.stringify(rewritten()) }, ...good())
  await run('--yes', '--rewrite')
  const now = readStudy(folder, 'arzttermin-verschieben.json')
  expect(now.greeting.audio).toBe('g.mp3')
  // The opening sentence is another one now: its audio would say the old words.
  expect(now.opening[0]).not.toHaveProperty('audio')
})

test('grades again the runs that came back with no grade before it pays for a rewrite', async () => {
  script.answers.push({ outcome: 'cut-off' }, ...good().slice(1), ...good().slice(0, 1))
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(0)
  // Eight runs, and one more for the run that was cut off; no letter was written.
  expect(script.requests).toHaveLength(9)
  expect(output).toContain('arzttermin-verschieben: passed')
  expect(output).not.toMatch(/after \d rewrite/)
})

test('marks a letter that --max-usd stopped in the middle of as stopped, and not as passed', async () => {
  script.answers.push(...good())
  const { output } = await run('--yes', '--max-usd', '0.3')
  expect(readReport(folder).letters['arzttermin-verschieben']).toMatchObject({ passed: false, stopped: true })
  expect(output).toContain('arzttermin-verschieben: STOPPED')
})

test('knows which grades are out of date: the letter file changed, or the versions of the instructions', async () => {
  writeLetter(folder, another('zweiter-brief'))
  script.answers.push(...good(), ...good())
  await run('--yes')
  expect(readReport(folder).letters['zweiter-brief']).toMatchObject({ gradingVersion: '2', hash: expect.stringMatching(/^[0-9a-f]{64}$/), studyVersion: '2' })

  // One file is edited, the other was graded with other instructions; a run of the third letter does not grade them.
  writeLetter(folder, { ...exampleLetter, signature: 'Eine Andere' })
  const report = readReport(folder)
  report.letters['zweiter-brief'].gradingVersion = '1'
  writeFileSync(`${folder}/study-report.json`, JSON.stringify(report))
  writeLetter(folder, another('dritter-brief', 3))
  script.requests.length = 0
  script.answers.push(...good())
  const { output } = await run('--yes', '--only', 'dritter-brief')
  const now = readReport(folder).letters
  expect(now['arzttermin-verschieben']).toMatchObject({ passed: false, stale: true })
  expect(now['zweiter-brief']).toMatchObject({ passed: false, stale: true })
  expect(now['dritter-brief']).toMatchObject({ passed: true })
  expect(output).toContain('arzttermin-verschieben: STALE')
  expect(output).toContain('zweiter-brief: STALE')
  // Without --only, they are graded again.
  expect(script.requests).toHaveLength(8)
})

test('warns in the dry run when the highest cost is above --max-usd', async () => {
  expect((await run('--max-usd', '0.05')).output).toMatch(/^Warning: the highest cost .* is above --max-usd \$0\.05/m)
  expect((await run()).output).not.toContain('Warning')
  expect((await run()).output).toContain('could pass $30.00')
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

/** The highest cost of every request that is sent, and of the whole dry run. */
function costs() {
  const sent: number[] = []
  const prepare = script.provider.prepare.bind(script.provider)
  script.provider.prepare = (request) => {
    const prepared = prepare(request)
    return { ...prepared, send: (signal) => (sent.push(prepared.maxCostUsd), prepared.send(signal)) }
  }
  return sent
}
const together = (output: string) => Number(/^Together at most \$([\d.]+);/m.exec(output)![1])

test('has in the dry run the most that can be sent: grading again what has no grade, and every rewrite at its largest', async () => {
  const dry = together((await run('--rewrite', '--max-usd', '1000')).output)
  const sent = costs()
  const long = (task: string, others: string) => {
    const judged = (level: string) => ({ level, quotes: [quoteOf], reason: { english: 'why '.repeat(60), german: 'Warum.' } })
    return JSON.stringify({ aboutTask: true, communication: judged(others), correctness: judged(others), corrections: [], task: judged(task), vocabulary: judged(others) })
  }
  // The most that happens: every answer comes in the wrong form first, one run has no grade and fails when it is graded
  // again, and every rewrite fails in the same way.
  const twice = (text: string) => [{ text: '{}' }, { text }]
  const grading = () => [...Array.from({ length: 3 }, () => twice(long('B1-good', 'B1-good'))), ...Array.from({ length: 3 }, () => twice(long('A2', 'A2'))), twice(long('B1', 'B1-good')), [{ outcome: 'cut-off' as const }], twice(long('A2', 'A2'))].flat()
  script.answers.push(...grading())
  for (let round = 0; round < 3; round += 1) script.answers.push({ text: '{}' }, { text: JSON.stringify(rewritten()) }, ...grading())
  await run('--yes', '--rewrite', '--max-usd', '1000')
  expect(script.answers).toEqual([])
  expect(sent.reduce((total, cost) => total + cost, 0)).toBeLessThanOrEqual(dry)
})

test('grades again what a rewrite got no grade for, before it writes another', async () => {
  script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  script.answers.push({ text: JSON.stringify(rewritten()) }, { outcome: 'cut-off' }, ...good().slice(1), ...good().slice(0, 1))
  const { code, output } = await run('--yes', '--rewrite')
  expect(code).toBe(0)
  // 8 runs, 1 letter, 8 runs and the one again.
  expect(script.requests).toHaveLength(18)
  expect(output).toContain('arzttermin-verschieben: passed (after 1 rewrite)')
})

test('keeps what it knew of the letter when --max-usd stops it during a rewrite', async () => {
  script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  script.answers.push({ text: JSON.stringify(rewritten()) }, ...good())
  const sent = costs()
  await run('--yes', '--rewrite')
  const upToLetter = sent.slice(0, 8).reduce((total, cost) => total + cost, 0)
  writeLetter(folder, exampleLetter)
  rmSync(`${folder}/study-report.json`)
  // Enough for the gradings and the rewrite, not for all of the grading of the rewrite.
  script.requests.length = 0
  script.answers.length = 0
  script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
  script.answers.push({ text: JSON.stringify(rewritten()) }, ...good())
  let limit = upToLetter
  while (script.requests.length < 11 && limit < 100) {
    limit += 0.05
    script.requests.length = 0
    script.answers.length = 0
    script.answers.push(...[verdict('B1'), verdict('B1-good'), verdict('B1-good'), ...a2(3), verdict('B1'), verdict('B1')].map((text) => ({ text })))
    script.answers.push({ text: JSON.stringify(rewritten()) }, ...good())
    writeLetter(folder, exampleLetter)
    await run('--yes', '--rewrite', '--max-usd', limit.toFixed(2))
  }
  const entry = readReport(folder).letters['arzttermin-verschieben']
  expect(entry).toMatchObject({ passed: false, stopped: true, rewrites: 1 })
  expect(entry.runs.b1).toHaveLength(3)
  expect(entry.runs.a2).toHaveLength(3)
  expect(entry.problems.join('\n')).toMatch(/B1 letter, run 1: .*\n[\s\S]*stopped by --max-usd during rewrite 1|stopped by --max-usd during rewrite 1/)
})

test('keeps the runs that were graded again when --max-usd stops it there', async () => {
  script.answers.push({ outcome: 'cut-off' }, { outcome: 'cut-off' }, ...good().slice(2), ...good().slice(0, 1))
  const sent = costs()
  await run('--yes', '--rewrite', '--max-usd', '1000')
  // The limit lets the eight runs and the first run again pass, not the second.
  const limit = sent.slice(0, 9).reduce((total, cost) => total + cost, 0)
  writeLetter(folder, exampleLetter)
  rmSync(`${folder}/study-report.json`)
  script.answers.push({ outcome: 'cut-off' }, { outcome: 'cut-off' }, ...good().slice(2), ...good().slice(0, 1))
  await run('--yes', '--rewrite', '--max-usd', (Math.ceil(limit * 100) / 100).toFixed(2))
  const entry = readReport(folder).letters['arzttermin-verschieben']
  expect(entry.stopped).toBe(true)
  expect(entry.runs.b1[0]).toMatchObject({ level: 'B1' })
})

test('says to run again for a stopped letter, and names the letters that were not graded', async () => {
  writeLetter(folder, another('zweiter-brief'))
  script.answers.push(...good())
  const { output } = await run('--yes', '--max-usd', '0.3')
  expect(output).toContain('run the command again')
  expect(output).toContain('zweiter-brief: not graded')
  expect(output).toContain('1 not graded')
})

test('gives every grading the time the site gives it, and sends it with the plan of the site', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  script.answers.push(...good())
  await run('--yes')
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual(Array(8).fill(PATIENCE.grading))
  expect(script.requests.map((request) => request.plan)).toEqual(Array(8).fill(undefined))
  timeout.mockRestore()
})
