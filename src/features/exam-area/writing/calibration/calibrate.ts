import { parseArgs } from 'node:util'

import { schreibenPoints } from '@/features/exam/scoring'
import { noTokens, type AiProvider, type PreparedRequest, type Tokens } from '@/lib/ai/provider'
import { toProviderRequest } from '@/lib/ai/request'
import { criteria, gradeOf, tooShortVerdict, type Grade } from '../grade'
import { gradingRequest } from '../grader'
import { GRADING_VERSION } from '../instructions'
import { isTooShort } from '../letter'
import { readRatedTexts, type RatedText } from './rated-texts'

const USAGE = 'Usage: pnpm exam:calibrate <folder> [--model <model>]… [--repeat 3] [--yes]'

/** How far the points of one text may be apart, of 20, for the grades to count as steady. */
const ALLOWED_SPREAD = 2
/** As on the site: an answer that doesn't fit the letter is asked for once more. */
const ANSWERS = 2
/** How often a request goes out that the provider did nothing with, and so charged nothing for. */
const SENDINGS = 3
const PATIENCE = 330_000

interface Surroundings {
  print: (text: string) => void
  /** The provider with this model for grading, or with its usual one. */
  provider: (model?: string) => AiProvider
}

interface Spent {
  costUsd: number
  tokens: Tokens
}

type Graded = Grade | string

/**
 * `pnpm exam:calibrate`: grades texts with known ratings several times, as the site would, and prints how far off the
 * grades are. Needs no database and no account, and prints nothing of a text. Returns the exit code.
 */
export async function runCalibration(args: readonly string[], { print, provider }: Surroundings): Promise<number> {
  const { confirmed, folder, models, repeat } = parse(args)
  const { findings, leftOut, texts } = readRatedTexts(folder)
  for (const note of leftOut) print(`Left out: ${note}`)
  if (findings.length > 0) {
    print(findings.join('\n'))
    return 1
  }
  if (texts.length === 0) throw new Error('There are no rated texts in this folder: it needs a JSON file for each (docs/exam-calibration.md).')

  const runs = models.map((model) => {
    const asked = provider(model)
    return { prepare: ({ points, situation, text }: RatedText) => asked.prepare(toProviderRequest(gradingRequest({ points, situation }, text))) }
  })
  const sent = texts.filter(({ text }) => !isTooShort(text))
  const maxUsd = repeat * ANSWERS * sum(runs.flatMap(({ prepare }) => sent.map((text) => prepare(text).maxCostUsd)))
  print(
    `${count(texts.length, 'text')}, ${count(models.length, 'model')}, ${count(repeat, 'time')} each: ` +
      `${count(texts.length * models.length * repeat, 'grade')}, at most ${count(sent.length * models.length * repeat * ANSWERS, 'request')} and ${dollars(maxUsd)}.`,
  )
  if (!confirmed) {
    print('Nothing was sent. The same command with --yes sends the texts to the AI provider and costs money.')
    return 0
  }

  print(`Version ${GRADING_VERSION} of the instructions.`)
  for (const { prepare } of runs) await calibrate(texts, prepare, repeat, print)
  return 0
}

function parse(args: readonly string[]) {
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      args: [...args],
      options: { model: { multiple: true, type: 'string' }, repeat: { default: '3', type: 'string' }, yes: { default: false, type: 'boolean' } },
    })
  } catch {
    throw new Error(USAGE)
  }
  const { positionals, values } = parsed
  if (positionals.length !== 1 || !/^[1-9]\d?$/.test(values.repeat)) throw new Error(USAGE)
  return { confirmed: values.yes, folder: positionals[0], models: values.model ?? [undefined], repeat: Number(values.repeat) }
}

/** Grades every text with one model, one after the other, and prints each as soon as it is there. */
async function calibrate(texts: RatedText[], prepare: (text: RatedText) => PreparedRequest, repeat: number, print: (text: string) => void) {
  const spent: Spent = { costUsd: 0, tokens: noTokens }
  const all: { grades: Graded[]; known: RatedText['known'] }[] = []
  const { model } = prepare(texts[0])
  print(`\n${model}`)

  try {
    for (const text of texts) all.push(await gradeOften(text, () => prepare(text), repeat, spent, print))
    summarize(model, all, print)
  } finally {
    // Also when it stops early: what was asked for is paid for.
    const { cacheRead, cacheWrite, input, output } = spent.tokens
    print(`Tokens: ${number(input + cacheWrite)} in, ${number(output)} out, ${number(cacheRead)} from the cache. Cost: $${spent.costUsd.toFixed(4)}.`)
  }
}

async function gradeOften(text: RatedText, prepare: () => PreparedRequest, repeat: number, spent: Spent, print: (text: string) => void) {
  const { known } = text
  print(`${text.file}: known ${known.level}${known.points ? `, ${pointsOf(criteria.map((criterion) => known.points![criterion]), schreibenPoints(known.points))}` : ''}`)
  const grades: Graded[] = []
  for (let time = 1; time <= repeat; time += 1) {
    const grade = isTooShort(text.text) ? gradeOf(tooShortVerdict) : await ask(text, prepare, spent)
    grades.push(grade)
    print(`  ${time}: ${typeof grade === 'string' ? `no grade (${grade})` : `${grade.level}, ${pointsOf(grade.criteria.map(({ points }) => points), grade.points)}`}`)
  }
  print(`  spread ${count(spreadOf(grades), 'point')}`)
  return { grades, known }
}

/** A grade, or why there is none. */
async function ask({ text }: RatedText, prepare: () => PreparedRequest, spent: Spent): Promise<Graded> {
  const { schema } = gradingRequest({ points: [], situation: '' }, text)
  let problem = ''
  for (let answer = 1; answer <= ANSWERS; answer += 1) {
    const { outcome, text: json } = await send(prepare(), spent)
    if (outcome === 'wrong-key' || outcome === 'spent') throw new Error(`The AI provider answers nothing any more (${outcome}).`)
    if (outcome !== 'answered') return outcome
    const verdict = schema.safeParse(parsed(json))
    if (verdict.success) return gradeOf(verdict.data)
    problem = 'invalid-answer'
  }
  return problem
}

async function send(request: PreparedRequest, spent: Spent) {
  for (let sending = 1; ; sending += 1) {
    const answer = await request.send(AbortSignal.timeout(PATIENCE))
    spent.costUsd += answer.costUsd
    spent.tokens = add(spent.tokens, answer.tokens)
    if (!answer.again || sending === SENDINGS) return answer
    await new Promise((resolve) => setTimeout(resolve, answer.again?.afterMs ?? 1_000 * 2 ** sending))
  }
}

function summarize(model: string, all: { grades: Graded[]; known: RatedText['known'] }[], print: (text: string) => void) {
  const pairs = all.flatMap(({ grades, known }) => grades.filter(isGrade).map((grade) => ({ grade, known })))
  const missing = sum(all.map(({ grades }) => grades.length)) - pairs.length
  const right = pairs.filter(({ grade, known }) => grade.level === known.level).length
  const spread = Math.max(...all.map(({ grades }) => spreadOf(grades)))
  const compared = pairs.flatMap(({ grade, known }) => (known.points ? [{ grade, points: known.points }] : []))
  const off = compared.map(({ grade, points }) => grade.points - schreibenPoints(points))

  const average = off.length > 0 ? `points off by ${mean(off.map(Math.abs)).toFixed(1)} on average (${signed(mean(off))}), ` : ''
  print(`${model}: ${right} of ${pairs.length} levels right, ${average}largest spread ${spread}`)
  if (compared.length > 0) {
    const each = criteria.map((criterion, index) => `${criterion} ${signed(mean(compared.map(({ grade, points }) => grade.criteria[index].points - points[criterion])))}`)
    print(`By criterion: ${each.join(', ')}`)
  }
  const problems = [
    ...(right < pairs.length ? [`${count(pairs.length - right, 'level')} wrong`] : []),
    ...(spread > ALLOWED_SPREAD ? [`the spread is over ${ALLOWED_SPREAD} points`] : []),
    ...(missing > 0 ? [`${count(missing, 'grade')} ${missing === 1 ? 'is' : 'are'} missing`] : []),
  ]
  print(problems.length > 0 ? `not passed: ${problems.join(', ')}` : `passed: every level is right, and no text's points are more than ${ALLOWED_SPREAD} apart`)
}

function parsed(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return undefined
  }
}

const isGrade = (grade: Graded): grade is Grade => typeof grade !== 'string'

function spreadOf(grades: Graded[]): number {
  const points = grades.filter(isGrade).map((grade) => grade.points)
  return points.length > 0 ? Math.max(...points) - Math.min(...points) : 0
}

const add = (a: Tokens, b: Tokens): Tokens => ({
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  input: a.input + b.input,
  output: a.output + b.output,
})
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const mean = (values: number[]) => sum(values) / values.length
const pointsOf = (each: number[], total: number) => `${String(total).padStart(2)} points (${each.join(' ')})`
const signed = (value: number) => (value.toFixed(1).replace('-', '') === '0.0' ? '0.0' : `${value > 0 ? '+' : ''}${value.toFixed(1)}`)
const count = (amount: number, what: string) => `${amount} ${what}${amount === 1 ? '' : 's'}`
const number = (value: number) => value.toLocaleString('en')
/** Rounded up: it is the most it can cost. */
const dollars = (value: number) => `$${(Math.ceil(value * 100) / 100).toFixed(2)}`
