import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { federalStateKeys, lidAnswers, lidQuestionKey, lidTopicKeys, STATE_TOPIC, type FederalState } from '@/features/exam/lid'
import { imageTypeOf, maxImageBytes } from '../../../collections/media/image-files'
import { parsed, type Problem } from '../exam-import/schema'

/**
 * The question catalogue of the test "Leben in Deutschland" (#152) as a private folder, like the exam bundle (ADR 0008):
 * `questions/` holds JSON files, each a list of catalogue questions, and `pictures/` their pictures. The document for
 * authors is `docs/lid-catalogue.md`. Reading needs no database.
 */

/** The invented example: the tests' catalogue, and the seed's where asked to. */
export const exampleCatalogueFolder = path.join(import.meta.dirname, 'example')

const text = z.string().trim().min(1, 'is empty')

const picture = z.strictObject({
  file: z
    .string()
    .regex(
      /^pictures\/[a-z0-9]+(-[a-z0-9]+)*\.(avif|jpe?g|png|webp)$/,
      'must be pictures/ and a name of lower-case letters, digits and hyphens that ends in .avif, .jpg, .jpeg, .png or .webp',
    ),
  /** What the picture shows, in German, for those who can't see it. */
  alt: text,
  /** Whose picture it is, where the catalogue names somebody. */
  credit: text.optional(),
})

const questionSchema = z
  .strictObject({
    number: z.int('must be a whole number').min(1, 'must be 1 or more').max(999, 'must be 999 or less'),
    state: z.enum(federalStateKeys).optional(),
    topic: z.enum(lidTopicKeys),
    question: text,
    options: z.array(text).length(4, { error: ({ input }) => `must hold 4 options, holds ${(input as unknown[]).length}` }),
    answer: z.enum(lidAnswers),
    picture: picture.optional(),
    explanation: z.strictObject({ english: text, german: text }).optional(),
  })
  .superRefine(({ options, state, topic }, context) => {
    if (new Set(options).size < options.length) context.addIssue({ code: 'custom', message: 'holds the same option twice', path: ['options'] })
    if ((topic === STATE_TOPIC) !== (state !== undefined)) {
      const message = state ? `must be "${STATE_TOPIC}" for a state question` : `"${STATE_TOPIC}" is only for state questions`
      context.addIssue({ code: 'custom', message, path: ['topic'] })
    }
  })

type QuestionFile = z.infer<typeof questionSchema>

/** A catalogue question as read from the folder. */
export interface CatalogueQuestion extends Omit<QuestionFile, 'state'> {
  /** `allgemein-<number>` or `<state>-<number>`: how the import recognises it. */
  key: string
  state: FederalState | null
}

/** What the checker found: an error stops the import, a warning does not. */
export interface CatalogueFinding extends Partial<Problem> {
  /** Relative to the folder. */
  file: string
  message: string
  /** The question's key, where it can be read. */
  question?: string
  severity: 'error' | 'warning'
}

export interface Catalogue {
  directory: string
  findings: CatalogueFinding[]
  questions: CatalogueQuestion[]
}

/** The JSON files of `questions/`, subfolders included, by name. What can't be followed is an error, never skipped. */
function questionFiles(directory: string, error: (file: string, message: string) => void): string[] {
  const root = path.join(directory, 'questions')
  if (!lstatSync(root, { throwIfNoEntry: false })) return []
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    error('questions', 'is not a folder')
    return []
  }
  const entries = readdirSync(root, { recursive: true, withFileTypes: true })
    .map((entry) => ({ entry, file: path.relative(directory, path.join(entry.parentPath, entry.name)) }))
    .sort((a, b) => (a.file < b.file ? -1 : 1))
  for (const { entry, file } of entries) {
    if (!entry.isFile() && !entry.isDirectory()) error(file, 'is a link or no regular file: put the file itself here')
  }
  return entries.filter(({ entry }) => entry.isFile() && entry.name.toLowerCase().endsWith('.json')).map(({ file }) => file)
}

function pictureProblem(directory: string, file: string): null | string {
  const target = path.join(directory, file)
  const found = lstatSync(target, { throwIfNoEntry: false })
  if (!found) return 'does not exist'
  if (!found.isFile()) return 'is a link or no regular file: put the file itself here'
  const bytes = readFileSync(target)
  if (!imageTypeOf(bytes)) return 'is not a JPEG, PNG, WebP or AVIF picture'
  return bytes.length > maxImageBytes ? 'is larger than 5 MB' : null
}

/** Reads the folder and checks every question on its own and all of them together. */
export function readCatalogue(directory: string): Catalogue {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) throw new Error(`There is no folder ${directory}`)
  const findings: CatalogueFinding[] = []
  const error = (file: string, message: string, rest: Partial<CatalogueFinding> = {}) => findings.push({ file, message, ...rest, severity: 'error' })

  const fileOf = new Map<string, string>()
  const questions: CatalogueQuestion[] = []
  for (const file of questionFiles(directory, error)) {
    let json: unknown
    try {
      json = JSON.parse(readFileSync(path.join(directory, file), 'utf8'))
    } catch (cause) {
      error(file, `is not valid JSON: ${(cause as Error).message}`)
      continue
    }
    if (!Array.isArray(json)) {
      error(file, 'must be a list of questions')
      continue
    }
    json.forEach((entry: unknown, index) => {
      const at = (field: string) => `[${index}]${field ? `.${field}` : ''}`
      const result = parsed(questionSchema, entry)
      const { number, state } = (entry ?? {}) as { number?: unknown; state?: unknown }
      const key = Number.isInteger(number) ? lidQuestionKey(number as number, (typeof state === 'string' ? state : null) as FederalState | null) : undefined
      const named = key ? { question: key } : {}
      // A broken question's number is taken too: a second one with it is a mistake of its own.
      const first = key && fileOf.get(key)
      if (first) error(file, `is already the number of a question in ${first}`, { field: at('number'), ...named })
      else if (key) fileOf.set(key, file)
      if ('problems' in result) {
        for (const { field, message } of result.problems) error(file, message, { field: at(field), ...named })
        return
      }
      if (first) return
      const question: CatalogueQuestion = { ...result.value, key: key!, state: result.value.state ?? null }
      if (question.picture) {
        const problem = pictureProblem(directory, question.picture.file)
        if (problem) return error(file, `${question.picture.file} ${problem}`, { field: at('picture.file'), ...named })
      }
      questions.push(question)
    })
  }
  if (fileOf.size === 0 && findings.length === 0) error('questions', 'holds no catalogue questions')
  return { directory, findings, questions }
}

export const hasCatalogueErrors = ({ findings }: Catalogue): boolean => findings.some(({ severity }) => severity === 'error')

/** The findings as the commands print them: per file, errors before warnings, then how many. */
export function formatCatalogueFindings({ findings, questions }: Catalogue): string {
  const lines: string[] = []
  const bySeverity = [...findings].sort((a, b) => a.severity.localeCompare(b.severity))
  for (const file of [...new Set(findings.map((finding) => finding.file))].sort()) {
    lines.push(file)
    for (const finding of bySeverity.filter((candidate) => candidate.file === file)) {
      lines.push(`  ${finding.severity}: ${finding.field ? `${finding.field} ` : ''}${finding.message}`)
    }
  }
  const count = (severity: CatalogueFinding['severity']) => findings.filter((finding) => finding.severity === severity).length
  const forStates = questions.filter(({ state }) => state !== null).length
  lines.push(
    `${questions.length} catalogue questions read: ${questions.length - forStates} general, ${forStates} for a federal state; ` +
      `${count('error')} errors, ${count('warning')} warnings.`,
  )
  return lines.join('\n')
}
