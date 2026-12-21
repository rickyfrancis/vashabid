// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { FakeProvider } from '@/lib/ai/fake/adapter'
import { PATIENCE } from '@/lib/ai/patience'
import { ratingsCsvOf, type RatingRow } from '../person/ratings-csv'
import { runCalibration } from './calibrate'

let folder: string
let provider: FakeProvider
let answers: string[]
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'vashabid-calibration-'))
  answers = []
  provider = new FakeProvider()
  Object.defineProperty(provider, 'next', { get: () => ({ outcome: 'answered', text: answers.shift() }) })
})
afterEach(() => rmSync(folder, { recursive: true }))

const letter = `Sehr geehrte Frau Lorenz, ich kann nicht kommen. ${'Ich bin leider krank. '.repeat(6)}`
const rated = (changes: object = {}) => ({
  known: { level: 'A2', points: { communication: 2, correctness: 2, task: 3, vocabulary: 2 } },
  points: ['Grund', 'Dauer', 'Übung', 'Frage'],
  situation: 'Schreiben Sie an Ihre Kursleiterin.',
  text: letter,
  ...changes,
})
const put = (name: string, content: unknown) => writeFileSync(path.join(folder, name), JSON.stringify(content))
function verdict(task: string, other = 'A2') {
  const judged = (level: string) => ({ level, quotes: ['ich kann nicht kommen'], reason: { english: 'Why.', german: 'Warum.' } })
  return JSON.stringify({ aboutTask: true, communication: judged(other), correctness: judged(other), corrections: [], task: judged(task), vocabulary: judged(other) })
}

async function run(...args: string[]) {
  const lines: string[] = []
  const models: (string | undefined)[] = []
  const code = await runCalibration([folder, ...args], {
    print: (line) => lines.push(line),
    provider: (model) => (models.push(model), provider),
  })
  return { code, models, output: lines.join('\n') }
}

test('says the highest possible cost and sends nothing before --yes', async () => {
  put('a.json', rated())
  put('b.json', rated())
  const { code, output } = await run('--repeat', '2')
  expect(output).toMatch(/^2 texts, 1 model, 2 times each: 4 grades, at most 8 requests and \$0\.\d+\.$/m)
  expect(output).toContain('--yes')
  expect(provider.last).toBeUndefined()
  expect(code).toBe(0)
})

test('gives every grading the time the site gives it', async () => {
  put('a.json', rated())
  answers = [verdict('A2-good'), verdict('A2-good'), verdict('A2-good')]
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  await run('--yes')
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual(Array(3).fill(PATIENCE.grading))
  timeout.mockRestore()
})

test('prints levels and points next to the known ones, how far they are off, the spread, tokens and cost', async () => {
  put('a.json', rated())
  // 9, 9 and 12 points; the known 9.
  answers = [verdict('A2-good'), verdict('A2-good'), verdict('B1-good', 'A2')]
  answers[2] = answers[2].replace('"level":"A2"', '"level":"A2-good"')
  const { code, output } = await run('--yes')
  expect(output).toContain('a.json: known A2,  9 points (3 2 2 2)')
  expect(output).toMatch(/1: A2, +9 points \(3 2 2 2\)/)
  expect(output).toMatch(/3: A2, +12 points \(5 3 2 2\)/)
  expect(output).toContain('spread 3 points')
  expect(output).toContain('fake: 3 of 3 levels right, points off by 1.0 on average (+1.0), largest spread 3')
  expect(output).toMatch(/task \+0\.7, communication \+0\.3, correctness 0\.0, vocabulary 0\.0/)
  expect(output).toContain('not passed: the spread is over 2 points')
  expect(output).toMatch(/Tokens: [\d,]+ in, [\d,]+ out, 0 from the cache\. Cost: \$0\.\d+\./)
  expect(output).not.toContain('Kursleiterin')
  expect(output).not.toContain('leider krank')
  expect(code).toBe(0)
})

test('says what was spent also when the provider answers no more', async () => {
  put('a.json', rated())
  const given = [{ outcome: 'answered', text: verdict('A2-good') }, { outcome: 'wrong-key' }]
  Object.defineProperty(provider, 'next', { get: () => given.shift() })
  const lines: string[] = []
  await expect(runCalibration([folder, '--yes'], { print: (line) => lines.push(line), provider: () => provider })).rejects.toThrow('wrong-key')
  expect(lines.at(-1)).toMatch(/^Tokens: .* Cost: \$0\.\d*[1-9]\d*\.$/)
})

test('passes when every level is right and no text moves by more than 2 points', async () => {
  put('a.json', rated({ known: { level: 'A2' } }))
  answers = [verdict('A2'), verdict('B1'), verdict('A2-good')]
  const { output } = await run('--yes')
  expect(output).toContain('a.json: known A2')
  expect(output).toContain('fake: 3 of 3 levels right, largest spread 2')
  expect(output).toContain('passed')
  expect(output).not.toContain('not passed')
})

test('grades as the site does: a made-up quote is asked for once more, and a text that is too short never goes out', async () => {
  put('a.json', rated())
  put('short.json', rated({ known: { level: 'below-A2' }, text: 'Ich bin krank.' }))
  const wrong = verdict('A2').replace('ich kann nicht kommen', 'steht nicht da')
  answers = [wrong, verdict('A2'), wrong, wrong]
  const { output } = await run('--yes', '--repeat', '2')
  expect(output).toMatch(/1: A2, +8 points/)
  expect(output).toContain('2: no grade (invalid-answer)')
  expect(output).toMatch(/1: below-A2, +0 points/)
  expect(output).toContain('not passed: 1 grade is missing')
  expect(answers).toEqual([])
})

test('takes several models', async () => {
  put('a.json', rated())
  const { models, output } = await run('--model', 'one', '--model', 'two')
  expect(models).toEqual(['one', 'two'])
  expect(output).toContain('2 models')
})

test.each([
  ['an unknown field', { extra: 1 }, /a\.json: .*extra/],
  ['a level nobody has', { known: { level: 'C1' } }, /a\.json: known\.level/],
  ['points over 5', { known: { level: 'A2', points: { communication: 2, correctness: 2, task: 6, vocabulary: 2 } } }, /a\.json: known\.points\.task/],
  ['points that make another level', { known: { level: 'B1', points: { communication: 2, correctness: 2, task: 2, vocabulary: 2 } } }, /a\.json: known\.level .*A2/],
  ['three points in the task', { points: ['a', 'b', 'c'] }, /a\.json: points/],
])('refuses %s, and names the file without its text', async (_what, changes, said) => {
  put('a.json', rated(changes))
  const { code, output } = await run('--yes')
  expect(code).toBe(1)
  expect(output).toMatch(said)
  expect(output).not.toContain('krank')
  expect(provider.last).toBeUndefined()
})

test.each([[[]], [['--repeat', '0']], [['--repeat', 'x']], [['--wrong']], [['--model']]])('explains itself when asked wrongly: %j', async (args) => {
  if (args.length > 0) put('a.json', rated())
  const asked = args.length > 0 ? run(...args) : runCalibration([], { print: () => {}, provider: () => provider })
  await expect(asked).rejects.toThrow(/pnpm exam:calibrate <folder>/)
})

test('says so when there are no texts', async () => {
  await expect(run()).rejects.toThrow(/no rated texts/)
})

/** A letter a person gave points, as the export of an admin has it. */
const exported = (id: number, text: string, changes: Partial<RatingRow> = {}): RatingRow => ({
  gradingVersion: '2',
  id,
  importKey: 'beispiel',
  mode: 'practice',
  model: 'fake',
  personPoints: { enteredAt: '2026-01-01T00:00:00.000Z', notes: { communication: '', correctness: '-weil', task: '', vocabulary: '' }, points: { communication: 2, correctness: 2, task: 3, vocabulary: 2 }, role: 'teacher' },
  situation: 'Schreiben Sie an Ihre Kursleiterin.',
  taskPoints: ['Grund', 'Dauer', 'Übung', 'Frage'],
  text,
  verdict: JSON.parse(verdict('B1-good')),
  version: 1,
  ...changes,
})

test("takes the admin's export of the letters a person gave points, as it is written (#157, review 1)", async () => {
  const file = path.join(folder, 'letter-ratings.csv')
  // A letter that begins like a formula gets a quote in the export; the calibration grades it without.
  const formula = `-${letter}`
  writeFileSync(file, ratingsCsvOf([exported(4, letter), exported(5, `${formula}\n\n"Gruß"`), exported(6, '')]))
  answers = [verdict('A2-good'), verdict('A2-good')]
  const lines: string[] = []
  const code = await runCalibration([file, '--repeat', '1', '--yes'], { print: (line) => lines.push(line), provider: () => provider })
  const output = lines.join('\n')
  // One unusable row is left out and said, the others are calibrated.
  expect(code).toBe(0)
  expect(output).toMatch(/^Left out: letter-ratings\.csv:4 \(text/m)
  expect(output).toMatch(/^2 texts, 1 model, 1 time each/m)
  expect(output).toContain('letter-ratings.csv:2')
  expect(output).toContain('letter-ratings.csv:3')
  const sent = JSON.stringify(provider.last)
  expect(sent).toContain('Gruß')
  expect(sent).toContain(JSON.stringify(formula).slice(1, 30))
  expect(sent).not.toContain(`'${formula.slice(0, 20)}`)
})
