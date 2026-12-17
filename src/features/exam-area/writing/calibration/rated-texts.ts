import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { areaLevel, examLevels, schreibenPoints } from '@/features/exam/scoring'
import { LETTER_POINTS, MAX_TEXT_LENGTH } from '../letter'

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

/** The rated texts of a folder and what is wrong with it. No finding repeats a text. */
export function readRatedTexts(folder: string): { findings: string[]; texts: RatedText[] } {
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
