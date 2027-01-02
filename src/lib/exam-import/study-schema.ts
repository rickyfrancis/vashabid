import { z } from 'zod'

import { examPartKeys, examTopicKeys } from '@/features/exam/parts'
import { examPhrasePurposes } from '@/features/exam/phrases'
import { foldedHeading, isTableLine, isTableRule, tableCells } from '@/features/exam/strategy-markdown'
import { studyCriteria, studyRegisters, type StudyLetter } from '@/features/exam/study-types'
import { between, exactly, name, parsed, text, topicIdea, type Checked, type Problem } from './schema'
import { words } from './warnings'

/**
 * The study letter and the strategy page of the exam bundle (#193): one schema each. The document for authors is
 * `docs/exam-bundle.md`.
 */

const trilingual = z.strictObject({ bangla: text, english: text, german: text })

const sentence = z.strictObject({
  audio: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'must be a file name').optional(),
  bangla: text,
  english: text,
  german: text,
  id: name,
  phrases: z.array(z.strictObject({ phrase: name, text })).min(1, 'is empty').optional(),
  variants: z.array(z.strictObject({ options: between(text, 2, 3, 'options'), text })).min(1, 'is empty').optional(),
})
const sentences = (min: number, max: number) => between(sentence, min, max, 'sentences')

const section = z.strictObject({
  a2: sentences(1, 2),
  point: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  sentences: sentences(2, 3),
  whyB1: trilingual,
})

const studyLetterSchema = z.strictObject({
  closing: sentences(1, 2),
  criteria: z.strictObject(Object.fromEntries(studyCriteria.map((criterion) => [criterion, trilingual])) as Record<(typeof studyCriteria)[number], typeof trilingual>),
  greeting: sentence,
  key: name,
  opening: sentences(1, 2),
  order: z.number().int().min(1, 'must be 1 or more'),
  phraseTable: z.array(z.strictObject({ purpose: z.enum(examPhrasePurposes), sentence: name })),
  points: exactly(text, 4, 'points'),
  register: z.enum(studyRegisters),
  sections: exactly(section, 4, 'sections'),
  signature: text,
  signOff: sentence,
  situation: text,
  title: text,
  topic: z.enum(examTopicKeys),
  topicIdea,
})

/** A study letter as its file in the exam bundle holds it. */
export type StudyLetterFile = z.infer<typeof studyLetterSchema>

export const studyWords = { max: 150, min: 90, warnBelow: 100, warnAbove: 125 } as const

/** The sentences of the B1 letter, in reading order, each with its field. */
function letterSentences(letter: StudyLetterFile) {
  return [
    { field: 'greeting', sentence: letter.greeting },
    ...letter.opening.map((sentence, index) => ({ field: `opening[${index}]`, sentence })),
    ...letter.sections.flatMap((section, at) =>
      section.sentences.map((sentence, index) => ({ field: `sections[${at}].sentences[${index}]`, sentence })),
    ),
    ...letter.closing.map((sentence, index) => ({ field: `closing[${index}]`, sentence })),
    { field: 'signOff', sentence: letter.signOff },
  ]
}

/** Every sentence of the letter, B1 and A2, in reading order, each with its field. */
export const everySentence = (letter: StudyLetterFile) => [
  ...letterSentences(letter),
  ...letter.sections.flatMap((section, at) => section.a2.map((sentence, index) => ({ field: `sections[${at}].a2[${index}]`, sentence }))),
]

/** The German texts of the B1 letter, in reading order. */
export const letterTexts = (letter: StudyLetterFile): string[] => [
  ...letterSentences(letter).map(({ sentence }) => sentence.german),
  letter.signature,
]

/** The words of the B1 letter: greeting, opening, the sections' sentences, closing, sign-off and signature. */
export const studyLetterWords = (letter: StudyLetterFile): number =>
  letterSentences(letter).reduce((total, { sentence }) => total + words(sentence.german), words(letter.signature))

/** What one field alone does not show. */
function contradictions(letter: StudyLetterFile): Problem[] {
  const problems: Problem[] = []
  const problem = (field: string, message: string) => problems.push({ field, message })

  letter.sections.forEach(({ point }, index) => {
    if (point !== index + 1) problem(`sections[${index}].point`, `must be ${index + 1}: the sections follow the order of the points`)
  })

  const ids = new Set<string>()
  for (const { field, sentence } of everySentence(letter)) {
    if (ids.has(sentence.id)) problem(`${field}.id`, `repeats the sentence id "${sentence.id}"`)
    ids.add(sentence.id)
  }

  for (const { field, sentence } of everySentence(letter)) {
    // Every phrase and variant text, with where it stands: the page marks the one place, so it must be one.
    const spans: { end: number; field: string; start: number; text: string }[] = []
    const place = (at: string, shown: string) => {
      const start = sentence.german.indexOf(shown)
      if (start < 0) return problem(at, `is not in the sentence: "${shown}"`)
      const times = sentence.german.split(shown).length - 1
      if (times > 1) return problem(at, `stands ${times} times in the sentence: "${shown}"`)
      spans.push({ end: start + shown.length, field: at, start, text: shown })
    }
    sentence.phrases?.forEach(({ text: shown }, index) => place(`${field}.phrases[${index}].text`, shown))
    sentence.variants?.forEach((variant, index) => {
      place(`${field}.variants[${index}].text`, variant.text)
      variant.options.forEach((option, at) => {
        if (option === variant.text) problem(`${field}.variants[${index}].options[${at}]`, 'is the text itself')
        else if (variant.options.indexOf(option) < at) {
          problem(`${field}.variants[${index}].options[${at}]`, `repeats the option "${option}"`)
        }
      })
    })
    spans.forEach((span, index) => {
      const before = spans.slice(0, index).find((other) => span.start < other.end && other.start < span.end)
      if (before) problem(span.field, `overlaps "${before.text}" in the same sentence`)
    })
  }

  letter.phraseTable.forEach(({ sentence }, index) => {
    if (!ids.has(sentence)) problem(`phraseTable[${index}].sentence`, `is not a sentence id of the letter: "${sentence}"`)
  })

  const count = studyLetterWords(letter)
  if (count < studyWords.min || count > studyWords.max) {
    problem('', `the letter has ${count} words, must be ${studyWords.min} to ${studyWords.max}`)
  }
  return problems
}

export function checkStudyLetter(value: unknown): Checked<StudyLetterFile> {
  const result = parsed(studyLetterSchema, value)
  if ('problems' in result) return result
  const problems = contradictions(result.value)
  return problems.length > 0 ? { problems } : result
}

/** The study letter as the site reads it: what the file holds is what the type says. */
export const asStudyLetter = (file: StudyLetterFile): StudyLetter => file as StudyLetter

export const strategyLanguages = ['en', 'de'] as const

/** What is not allowed in any text of a line, a table's cells included. */
const textProblems: [RegExp, string][] = [
  [/!\[/, 'images are not allowed'],
  [/\[[^\]]*\]\s*[(\[]|^\s*\[[^\]]*\]:|\bhttps?:\/\/|\bwww\./i, 'links are not allowed'],
  [/<\/?[a-zA-Z!][^>]*>/, 'HTML is not allowed'],
  [/[<>]/, '< and > are not allowed'],
]
const emphasisProblem: [RegExp, string] = [/(^|[^\p{L}\p{N}_])_{1,2}[^_\s][^_]*_{1,2}(?![\p{L}\p{N}_])/u, 'write bold with ** and italic with *']
const otherProblems: [RegExp, string][] = [
  [/~~/, 'strikethrough is not allowed'],
  [/`/, 'code is not allowed'],
]
const firstProblem = (rules: [RegExp, string][], line: string) => rules.find(([pattern]) => pattern.test(line))?.[1]

const noRule = 'a table needs a line of dashes under its header row'

/** What is wrong with one table: lines that start with a pipe, one after the other. `first` is the header's line. */
function tableProblems(lines: readonly string[], first: number): string[] {
  const problems: string[] = []
  const found = (at: number, message: string) => problems.push(`line ${first + at}: ${message}`)
  const rows = lines.map(tableCells)
  rows.forEach((cells, at) => {
    const line = lines[at]
    const message =
      cells === null ? 'a table row starts and ends with |'
        : line.includes('\\|') ? 'a | inside a cell is not supported'
          : firstProblem([...textProblems, emphasisProblem, ...otherProblems], line)
    if (message) found(at, message)
  })
  if (problems.length > 0) return problems
  const [header, rule, ...body] = rows as string[][]
  if (!rule) return [`line ${first}: ${noRule}`]
  if (!isTableRule(rule)) return [`line ${first + 1}: ${noRule}`]
  ;[rule, ...body].forEach((cells, at) => {
    if (cells.length !== header.length) found(at + 1, `has ${cells.length} cells, the header row has ${header.length}`)
  })
  if (problems.length === 0 && body.length === 0) found(1, 'a table needs a row under its line of dashes')
  return problems
}

/**
 * The Markdown a strategy page may use: `##` headings (`## +` for a folded section), paragraphs, `-` and `1.` lists,
 * `**bold**`, `*italic*` and tables in GitHub's pipe form.
 */
export function markdownProblems(body: string): string[] {
  const problems: string[] = []
  const lines = body.split('\n')
  let fenced = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const at = `line ${index + 1}: `
    const before = lines[index - 1] ?? ''
    const found = (message: string) => problems.push(`${at}${message}`)
    if (/^\s*(```|~~~)/.test(line)) {
      if (!fenced) found('code is not allowed')
      fenced = !fenced
      continue
    }
    if (fenced) continue
    if (isTableLine(line)) {
      let end = index + 1
      while (end < lines.length && isTableLine(lines[end])) end += 1
      problems.push(...tableProblems(lines.slice(index, end), index + 1))
      index = end - 1
      continue
    }
    const text = firstProblem(textProblems, line)
    const folded = foldedHeading.exec(line)
    if (text) found(text)
    else if (folded && !folded[1]) found('a folded section needs a title')
    else if (/^#/.test(line) && !/^## \S/.test(line)) found('only ## headings are allowed')
    else if (/^\s*=+\s*$/.test(line) || (/^\s*-+\s*$/.test(line) && before.trim() !== '')) found('setext headings are not allowed')
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) found('horizontal rules are not allowed')
    else if (/^( {4,}|\t)/.test(line)) found('indented code is not allowed')
    else if (/^ {2,3}([-*+]|\d+\.) /.test(line)) found('nested lists are not allowed')
    else if (/^\s*[*+] /.test(line)) found('write lists with "-"')
    else if (/^\s*\d+\)\s/.test(line)) found('write numbered lists with "1."')
    else if (emphasisProblem[0].test(line)) found(emphasisProblem[1])
    else if (/\|/.test(line)) found('a table row starts and ends with |')
    else {
      const other = firstProblem(otherProblems, line)
      if (other) found(other)
    }
  }
  return problems
}

/** What a further page's name may not be: the file name would read as a language. */
const languageCodes: readonly string[] = [...strategyLanguages, 'bn']
const wholeFromOne = 'must be a whole number, 1 or more'

const strategySchema = z.strictObject({
  part: z.enum(examPartKeys),
  /** A further page of the part (#282): its name and its place among them. The main page has neither. */
  page: name.refine((value) => !languageCodes.includes(value), 'must not be a language code').optional(),
  order: z.number({ error: wholeFromOne }).int(wholeFromOne).min(1, wholeFromOne).optional(),
  language: z.enum(strategyLanguages),
  title: text,
  body: text,
})
/** The import key of a strategy page, and what there is one of: `schreiben.en`, or `schreiben.<page>.en`. */
export const strategyPageKey = ({ language, page, part }: { language: string; page?: string; part: string }) =>
  [part, ...(page ? [page] : []), language].join('.')

/** A strategy page as its file holds it: the front matter and the Markdown body. */
export type StrategyPageFile = z.infer<typeof strategySchema>

export function checkStrategyPage(value: unknown): Checked<StrategyPageFile> {
  const result = parsed(strategySchema, value)
  if ('problems' in result) return result
  const problems = markdownProblems(result.value.body).map((message) => ({ field: 'body', message }))
  const { order, page } = result.value
  if ((page === undefined) !== (order === undefined)) {
    problems.unshift({ field: page === undefined ? 'page' : 'order', message: 'is missing: a further page has both page and order' })
  }
  return problems.length > 0 ? { problems } : result
}
