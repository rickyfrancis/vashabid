import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { areaLevel, examLevels, schreibenPoints } from '@/features/exam/scoring'
import { criteria } from '../grade'
import { LETTER_POINTS, MAX_TEXT_LENGTH } from '../letter'
import { parseCsv } from '../person/csv'

const points = z.int().min(0).max(5)

/** A letter that somebody has rated, with its task. One JSON file each, in a folder that is not in the repository. */
const ratedText = z.strictObject({
  known: z
    .strictObject({
      level: z.enum(examLevels),
      points: z.strictObject({ communication: points, correctness: points, task: points, vocabulary: points }).optional(),
    })
    .check(({ issues, value }) => {
      if (!value.points || issues.length > 0) return
      const level = areaLevel('schreiben', schreibenPoints(value.points))
      if (level !== value.level) issues.push({ code: 'custom', input: undefined, message: `does not go with the points, which make ${level}`, path: ['level'] })
    }),
  points: z.array(z.string().trim().min(1)).length(LETTER_POINTS),
  situation: z.string().trim().min(1),
  text: z.string().trim().min(1).max(MAX_TEXT_LENGTH),
})
export type RatedText = z.infer<typeof ratedText> & { file: string }

/**
 * The rated texts of a folder, or of the admin's export of the letters a person gave points (#157), and what is wrong with
 * them. No finding repeats a text.
 */
export function readRatedTexts(place: string): { findings: string[]; leftOut: string[]; texts: RatedText[] } {
  return statSync(place).isFile() ? readExport(place) : { ...readFolder(place), leftOut: [] }
}

function readFolder(folder: string): { findings: string[]; texts: RatedText[] } {
  const findings: string[] = []
  const texts: RatedText[] = []
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json')).sort()) {
    let content: unknown
    try {
      content = JSON.parse(readFileSync(path.join(folder, file), 'utf8'))
    } catch {
      findings.push(`${file}: is not JSON`)
      continue
    }
    const read = ratedText.safeParse(content)
    if (read.success) texts.push({ ...read.data, file })
    else findings.push(...read.error.issues.map(({ message, path: where }) => `${file}: ${[where.join('.'), message].filter(Boolean).join(' ')}`))
  }
  return { findings, texts }
}

/** What the export guarded against a spreadsheet's formulas, as it was written (review 1). */
const unguarded = (text: string) => (/^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text)

/**
 * `letter-ratings.csv`: each letter with a person's points is a rated text, with the level its points make. The app wrote
 * the file, so a row that can't be used (an empty letter, say) is left out with a note, not a finding that stops the
 * run (review 1).
 */
function readExport(file: string): { findings: string[]; leftOut: string[]; texts: RatedText[] } {
  const name = path.basename(file)
  const [head = [], ...records] = parseCsv(readFileSync(file, 'utf8'))
  const leftOut: string[] = []
  const texts: RatedText[] = []
  const column = (record: string[], key: string) => unguarded(record[head.indexOf(key)] ?? '')
  for (const [index, record] of records.entries()) {
    const where = `${name}:${index + 2}`
    const points = Object.fromEntries(criteria.map((criterion) => [criterion, Number(column(record, `person_${criterion}`) || Number.NaN)]))
    const read = ratedText.safeParse({
      known: { level: column(record, 'person_level'), points },
      points: column(record, 'task_points').split(' | '),
      situation: column(record, 'situation'),
      text: column(record, 'text'),
    })
    if (read.success) texts.push({ ...read.data, file: where })
    else leftOut.push(`${where} (${read.error.issues.map(({ message, path: at }) => [at.join('.'), message].filter(Boolean).join(' ')).join('; ')})`)
  }
  return { findings: [], leftOut, texts }
}
