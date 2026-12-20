import { z } from 'zod'

import { examPartKeys, examTopicKeys } from '@/features/exam/parts'
import { examPhrasePurposes } from '@/features/exam/phrases'
import { studyCriteria, studyRegisters, type StudyLetter } from '@/features/exam/study-types'
import { between, exactly, name, parsed, text, type Checked, type Problem } from './schema'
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
})

/** A study letter as its file in the exam bundle holds it. */
export type StudyLetterFile = z.infer<typeof studyLetterSchema>

export const studyWords = { max: 150, min: 90, warnBelow: 100, warnAbove: 140 } as const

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

  const everySentence = [
    ...letterSentences(letter),
    ...letter.sections.flatMap((section, at) =>
      section.a2.map((sentence, index) => ({ field: `sections[${at}].a2[${index}]`, sentence })),
    ),
  ]
  const ids = new Set<string>()
  for (const { field, sentence } of everySentence) {
    if (ids.has(sentence.id)) problem(`${field}.id`, `repeats the sentence id "${sentence.id}"`)
    ids.add(sentence.id)
  }

  for (const { field, sentence } of everySentence) {
    sentence.phrases?.forEach(({ text: shown }, index) => {
      if (!sentence.german.includes(shown)) problem(`${field}.phrases[${index}].text`, `is not in the sentence: "${shown}"`)
    })
    sentence.variants?.forEach((variant, index) => {
      if (!sentence.german.includes(variant.text)) problem(`${field}.variants[${index}].text`, `is not in the sentence: "${variant.text}"`)
      variant.options.forEach((option, place) => {
        if (option === variant.text) problem(`${field}.variants[${index}].options[${place}]`, 'is the text itself')
        else if (variant.options.indexOf(option) < place) {
          problem(`${field}.variants[${index}].options[${place}]`, `repeats the option "${option}"`)
        }
      })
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

/** The Markdown a strategy page may use: `##` headings, paragraphs, `-` and `1.` lists, `**bold**` and `*italic*`. */
export function markdownProblems(body: string): string[] {
  const problems: string[] = []
  let fenced = false
  body.split('\n').forEach((line, index) => {
    const at = `line ${index + 1}: `
    if (/^\s*(```|~~~)/.test(line)) {
      if (!fenced) problems.push(`${at}code is not allowed`)
      fenced = !fenced
      return
    }
    if (fenced) return
    if (/!\[/.test(line)) problems.push(`${at}images are not allowed`)
    else if (/\[[^\]]*\]\([^)]*\)|\bhttps?:\/\/|\bwww\./i.test(line)) problems.push(`${at}links are not allowed`)
    else if (/<\/?[a-zA-Z!][^>]*>/.test(line)) problems.push(`${at}HTML is not allowed`)
    else if (/^#/.test(line) && !/^## \S/.test(line)) problems.push(`${at}only ## headings are allowed`)
    else if (/^\s*[*+] /.test(line)) problems.push(`${at}write lists with "-"`)
    else if (/^\s*>/.test(line)) problems.push(`${at}quotes are not allowed`)
    else if (/^\s*\|/.test(line)) problems.push(`${at}tables are not allowed`)
  })
  return problems
}

const strategySchema = z.strictObject({
  part: z.enum(examPartKeys),
  language: z.enum(strategyLanguages),
  title: text,
  body: text,
})
/** A strategy page as its file holds it: the front matter and the Markdown body. */
export type StrategyPageFile = z.infer<typeof strategySchema>

export function checkStrategyPage(value: unknown): Checked<StrategyPageFile> {
  const result = parsed(strategySchema, value)
  if ('problems' in result) return result
  const problems = markdownProblems(result.value.body).map((message) => ({ field: 'body', message }))
  return problems.length > 0 ? { problems } : result
}
