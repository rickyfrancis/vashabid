// @vitest-environment node
import { rmSync } from 'node:fs'

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { patienceForTokens } from '@/lib/ai/patience'
import { runStudyCommand } from './command'
import { studyPlans } from './settings'
import { writeLetter } from './study-folder'
import { bundleFolder, readStudy, scriptedProvider, studyFiles } from './test-support/bundle-folder'
import { exampleDraft } from './test-support/example-letter'

let folder: string
let script: ReturnType<typeof scriptedProvider>
beforeEach(() => {
  folder = bundleFolder()
  script = scriptedProvider()
})
afterEach(() => rmSync(folder, { recursive: true }))

const candidate = (situation: string, changes: object = {}) => ({ points: ['Grund', 'Wann', 'Wo', 'Frage'], recipient: 'Frau Berger', register: 'formal', situation, topic: 'gesundheit', ...changes })
const sewing = 'Sie besuchen einen Nähkurs an der Volkshochschule. Nächste Woche können Sie nicht kommen. Schreiben Sie an Ihre Kursleiterin, Frau Lorenz.'
const doctor = 'Sie haben nächste Woche einen Termin bei Ihrer Hausärztin, Frau Dr. Arnold. Sie müssen ihn verschieben. Schreiben Sie an die Ärztin.'
const bicycle = 'Ihr Fahrrad wurde im Hof gestohlen. Schreiben Sie an die Hausverwaltung und fragen Sie nach einem Abstellraum.'
const neighbour = 'Ihr Nachbar feiert jeden Abend laut Musik. Schreiben Sie an Ihren Nachbarn, Herrn Costa.'
const situations = (...list: object[]) => JSON.stringify({ candidates: list })
const letter = (title: string, changes: object = {}) => JSON.stringify({ ...exampleDraft(), title, ...changes })

/** A letter for du, with no phrase links: the example phrase is for Sie. */
const informal = (title: string) => {
  const draft = exampleDraft()
  delete draft.sections[0].sentences[0].phrases
  return JSON.stringify({ ...draft, register: 'informal', title })
}

async function run(command: 'generate' | 'verify', ...args: string[]) {
  const lines: string[] = []
  const code = await runStudyCommand(command, [folder, ...args], { plans: studyPlans({}), print: (line) => lines.push(line), provider: script.provider })
  return { code, output: lines.join('\n') }
}

test('says the highest cost of each step and the total, and sends and writes nothing before --yes', async () => {
  const { code, output } = await run('generate', '--count', '3')
  expect(code).toBe(0)
  expect(output).toMatch(/^Situations: 1 request, at most \$\d+\.\d\d /m)
  expect(output).toMatch(/^Letters: 3 letters, at most \d+ requests and \$\d+\.\d\d\./m)
  expect(output).toMatch(/^Together at most \$\d+\.\d\d;/m)
  expect(output).toContain('--yes')
  expect(script.requests).toEqual([])
  expect(() => studyFiles(folder)).toThrow()
})

test('has a limit of 40 dollars unless told otherwise, and warns when the highest cost is above the limit', async () => {
  expect((await run('generate', '--count', '1')).output).toContain('could pass $40.00')
  expect((await run('generate', '--count', '10', '--max-usd', '0.5')).output).toMatch(/^Warning: the highest cost .* is above --max-usd \$0\.50/m)
})

test('invents situations, drops one that repeats a letter task of the bundle, writes a letter for each of the rest, and says what it spent', async () => {
  script.answers.push({ text: situations(candidate(sewing, { topic: 'unterricht' }), candidate(doctor), candidate(bicycle, { topic: 'wohnen' })) })
  script.answers.push({ text: letter('Arzttermin verschieben') }, { text: letter('Fahrrad gestohlen') })
  const { code, output } = await run('generate', '--yes', '--count', '2')

  expect(code).toBe(0)
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json', 'fahrrad-gestohlen.json'])
  const written = readStudy(folder, 'arzttermin-verschieben.json')
  expect(written).toMatchObject({ key: 'arzttermin-verschieben', order: 1, register: 'formal', situation: doctor, topic: 'gesundheit' })
  expect(written.greeting.id).toBe('g')
  expect(written.sections[0].sentences[0].id).toBe('p1s1')
  expect(readStudy(folder, 'fahrrad-gestohlen.json')).toMatchObject({ order: 2, situation: bicycle })
  expect(output).toContain('Left out: "Sie besuchen einen Nähkurs')
  expect(output).toContain('repeats a letter task')
  expect(output).toMatch(/Tokens: [\d,]+ in, [\d,]+ out, 0 from the cache\. Cost: \$\d+\.\d{4}\./)
  // The situations step was asked for more than were wanted, with the tasks that exist as data.
  expect(JSON.stringify(script.requests[0])).toContain('Nähkurs')
})

test('tells the situations step how many tasks of each register it wants, mostly formal', async () => {
  await run('generate', '--yes', '--count', '10')
  // 15 are asked for (the extra ones may repeat a task), in the same shares.
  expect(JSON.stringify(script.requests[0])).toContain('formal: 10')
  expect(JSON.stringify(script.requests[0])).toContain('semi-formal: 3')
  expect(JSON.stringify(script.requests[0])).toContain('informal: 2')
})

test('turns the phrase table into sentence ids, and names an entry that matches no sentence', async () => {
  const draft = exampleDraft()
  draft.phraseTable.push({ purpose: 'suggest', sentence: 'Ein Satz, den es nicht gibt.' })
  script.answers.push({ text: situations(candidate(doctor)) }, { text: JSON.stringify({ ...draft, title: 'Arzttermin verschieben' }) })
  const { output } = await run('generate', '--yes', '--count', '1')
  expect(readStudy(folder, 'arzttermin-verschieben.json').phraseTable).toEqual([{ purpose: 'apologise', sentence: 'p1s1' }])
  expect(output).toContain('Dropped a phrase table entry of arzttermin-verschieben (phrase table: "Ein Satz, den es nicht gibt." is no sentence of the B1 letter)')
})

test('gives the letter step the exam phrases of the register, and the situation and points of the candidate', async () => {
  script.answers.push({ text: situations(candidate(doctor)) }, { text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--count', '1')
  const sent = JSON.stringify(script.requests[1])
  expect(sent).toContain('beispiel-verschieben')
  expect(sent).not.toContain('beispiel-vorschlagen')
  expect(sent).toContain('Hausärztin')
  expect(sent).toContain('Grund')
})

test('asks once more for a letter whose phrase link is wrong, and drops the link if it is wrong again', async () => {
  const wrong = (draft = exampleDraft()) => {
    draft.sections[0].sentences[0].phrases = [{ phrase: 'gibt-es-nicht', text: 'Leider' }]
    return JSON.stringify(draft)
  }
  script.answers.push({ text: situations(candidate(doctor)) }, { text: wrong() }, { text: wrong() })
  const { output } = await run('generate', '--yes', '--count', '1')
  expect(script.requests).toHaveLength(3)
  // The second try is told what was wrong, as data.
  expect(JSON.stringify(script.requests[2])).toContain('p1s1: no exam phrase')
  expect(output).toContain('Dropped a phrase link of arzttermin-verschieben (p1s1: no exam phrase "gibt-es-nicht")')
  expect(readStudy(folder, 'arzttermin-verschieben.json').sections[0].sentences[0]).not.toHaveProperty('phrases')
})

test('does not write a letter that breaks a rule of the format after the second try, and says why', async () => {
  const short = (draft = exampleDraft()) => JSON.stringify({ ...draft, sections: draft.sections.map((section) => ({ ...section, sentences: [section.sentences[0], { ...section.sentences[1], german: 'Ja.' }] })) })
  script.answers.push({ text: situations(candidate(doctor)) }, { text: short() }, { text: short() })
  const { code, output } = await run('generate', '--yes', '--count', '1')
  expect(code).toBe(1)
  expect(output).toMatch(/Not written: .*words, it needs 100 to 125/)
  expect(() => studyFiles(folder)).toThrow()
})

test('asks again for a letter that goes on with a capital after the greeting, and says so', async () => {
  const capital = (draft = exampleDraft()) => {
    draft.opening[0].german = draft.opening[0].german.replace(/^ich/, 'Ich')
    return JSON.stringify(draft)
  }
  script.answers.push({ text: situations(candidate(doctor)) }, { text: capital() }, { text: letter('Arzttermin verschieben') })
  const { code } = await run('generate', '--yes', '--count', '1')
  expect(code).toBe(0)
  expect(JSON.stringify(script.requests[2])).toContain('follows the comma of the greeting')
  expect(readStudy(folder, 'arzttermin-verschieben.json').opening[0].german).toMatch(/^ich /)
})

test('writes the letter of the one key again, with its stored task, and keeps its key and order', async () => {
  script.answers.push({ text: situations(candidate(doctor)) }, { text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--count', '1')
  script.requests.length = 0
  script.answers.push({ text: letter('Ein anderer Titel', { register: 'informal' }) })
  const { code } = await run('generate', '--yes', '--only', 'arzttermin-verschieben')
  expect(code).toBe(0)
  expect(script.requests).toHaveLength(1)
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
  // The task is the stored one, whatever the answer repeats.
  expect(readStudy(folder, 'arzttermin-verschieben.json')).toMatchObject({ key: 'arzttermin-verschieben', order: 1, register: 'formal', situation: doctor })
})

test('stops before the first request that would pass --max-usd, and sends nothing', async () => {
  script.answers.push({ text: situations(candidate(doctor), candidate(bicycle, { topic: 'wohnen' })) }, { text: letter('Arzttermin verschieben') }, { text: letter('Fahrrad gestohlen') })
  const { code, output } = await run('generate', '--yes', '--count', '2', '--max-usd', '0.01')
  expect(code).toBe(1)
  expect(output).toContain('Stopped before a request that could pass the limit of $0.01')
  expect(script.requests).toEqual([])
})

test('counts the highest cost of what was sent: it stops before the second letter, keeps the first and says so', async () => {
  script.answers.push({ text: situations(candidate(doctor), candidate(bicycle, { topic: 'wohnen' })) }, { text: letter('Arzttermin verschieben') }, { text: letter('Fahrrad gestohlen') })
  // The situations (about $0.04) and one letter (about $0.10) fit; a second letter would pass $0.20.
  const { code, output } = await run('generate', '--yes', '--count', '2', '--max-usd', '0.2')
  expect(code).toBe(1)
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json'])
  expect(output).toContain('Stopped before a request that could pass the limit of $0.20')
  expect(output).toMatch(/Cost: \$0\.\d{4}\./)
})

test('numbers a new letter after the letters that are there, and takes their situations for tasks that exist', async () => {
  script.answers.push({ text: situations(candidate(doctor)) }, { text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--count', '1')
  script.answers.push({ text: situations(candidate(doctor.replace('nächste Woche', 'übernächste Woche')), candidate(neighbour, { topic: 'wohnen', register: 'informal' })) }, { text: informal('Laute Musik') })
  const { output } = await run('generate', '--yes', '--count', '1')
  expect(output).toContain('repeats a letter task')
  expect(studyFiles(folder)).toEqual(['arzttermin-verschieben.json', 'laute-musik.json'])
  expect(readStudy(folder, 'laute-musik.json')).toMatchObject({ order: 2 })
})

test.each([[[]], [['--count', '0']], [['--max-usd', 'x']], [['--wrong']], [['--only']]])('explains itself when asked wrongly: %j', async (args) => {
  const asked = runStudyCommand('generate', args.length === 0 ? [] : [folder, ...args], { plans: studyPlans({}), print: () => {}, provider: script.provider })
  await expect(asked).rejects.toThrow(/pnpm exam:study:generate <folder>/)
})

test('keeps the audio of the sentences that stay the same when it writes a letter again', async () => {
  script.answers.push({ text: situations(candidate(doctor)) }, { text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--count', '1')
  const stored = readStudy(folder, 'arzttermin-verschieben.json')
  stored.greeting.audio = 'g.mp3'
  writeLetter(folder, stored)
  script.answers.push({ text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--only', 'arzttermin-verschieben')
  expect(readStudy(folder, 'arzttermin-verschieben.json').greeting.audio).toBe('g.mp3')
})

test('gives the writing steps time in step with their room for output', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  script.answers.push({ text: situations(candidate(doctor)) }, { text: letter('Arzttermin verschieben') })
  await run('generate', '--yes', '--count', '1')
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([patienceForTokens(studyPlans({}).situations.maxTokens), patienceForTokens(studyPlans({}).writing.maxTokens)])
  timeout.mockRestore()
})
