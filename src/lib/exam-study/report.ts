import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { criteria, type Criterion, type CriterionLevel } from '@/features/exam-area/writing/grade'
import { GRADING_VERSION } from '@/features/exam-area/writing/instructions'
import type { ExamLevel } from '@/features/exam/scoring'
import { labels, type LetterKind, type Run } from './gate'
import { STUDY_VERSION } from './instructions'

/** One run as the report has it: points and levels, never any text of the letter. */
export interface RunReport {
  criteria?: Record<Criterion, { level: CriterionLevel; points: number }>
  failure?: string
  level?: ExamLevel
  max?: number
  points?: number
}

export interface LetterReport {
  key: string
  /** Why it fails, by rule, after the last round; none when it passes. */
  problems: string[]
  /** The letter must be replaced by one of another situation: it still fails after every rewrite. */
  replace: boolean
  /** How many times it was written again. */
  rewrites: number
  runs: Partial<Record<LetterKind, RunReport[]>>
  passed: boolean
}

export interface Report {
  gradingVersion: string
  letters: Record<string, LetterReport>
  studyVersion: string
}

export const runReport = (run: Run): RunReport =>
  'failure' in run
    ? { failure: run.failure }
    : {
        criteria: Object.fromEntries(run.criteria.map(({ criterion, level, points }) => [criterion, { level, points }])) as RunReport['criteria'],
        level: run.level,
        max: run.max,
        points: run.points,
      }

/** At the root of the bundle, so that the reader of the `study` folder never sees it. */
const FILE = 'study-report.json'
const SUMMARY = 'study-report.txt'

/** The report of earlier runs of the folder, so that a run with `--only` keeps the other letters. */
export function readReport(directory: string): Report {
  const file = path.join(directory, FILE)
  const fresh: Report = { gradingVersion: GRADING_VERSION, letters: {}, studyVersion: STUDY_VERSION }
  if (!existsSync(file)) return fresh
  try {
    const { letters } = JSON.parse(readFileSync(file, 'utf8')) as Report
    return { ...fresh, letters: letters ?? {} }
  } catch {
    return fresh
  }
}

export function writeReport(directory: string, report: Report, summary: readonly string[]): void {
  writeFileSync(path.join(directory, FILE), `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(path.join(directory, SUMMARY), `${summary.join('\n')}\n`)
}

const pointsLine = ({ criteria: each, failure, level, max, points }: RunReport) =>
  failure !== undefined ? `no grade (${failure})` : `${level}, ${String(points).padStart(2)} of ${max} points (${criteria.map((criterion) => each![criterion].points).join(' ')})`

/** The report as a person reads it: for each letter its runs, then the letters to replace. Points are in the order task, communication, correctness, vocabulary. */
export function summaryOf(report: Report, keys: readonly string[]): string[] {
  const lines: string[] = []
  for (const key of keys) {
    const letter = report.letters[key]
    if (!letter) continue
    lines.push(`${key}: ${letter.passed ? 'passed' : 'FAILED'}${letter.rewrites > 0 ? ` (after ${letter.rewrites} ${letter.rewrites === 1 ? 'rewrite' : 'rewrites'})` : ''}`)
    for (const [kind, runs] of Object.entries(letter.runs) as [LetterKind, RunReport[]][]) {
      runs.forEach((run, index) => lines.push(`  ${labels[kind]}, run ${index + 1}: ${pointsLine(run)}`))
    }
    for (const problem of letter.problems) lines.push(`  fails: ${problem}`)
  }
  const failed = keys.filter((key) => report.letters[key] && !report.letters[key].passed)
  const passed = keys.filter((key) => report.letters[key]?.passed)
  lines.push(`${passed.length} passed, ${failed.length} failed.`)
  const replace = failed.filter((key) => report.letters[key].replace)
  if (replace.length > 0) lines.push(`Replace the situation of: ${replace.join(', ')}.`)
  else if (failed.length > 0) lines.push(`Run again with --rewrite to write ${failed.join(', ')} again with the grader's corrections.`)
  return lines
}
