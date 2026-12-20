import { z } from 'zod'

import { examTopicKeys, type ExamTopic } from '@/features/exam/parts'
import { examPhrasePurposes } from '@/features/exam/phrases'
import { studyRegisters } from '@/features/exam/study-types'
import type { AiData } from '@/lib/ai/types'
import type { Draft } from './finish'

const text = (description?: string) => {
  const field = z.string().trim().min(1)
  return description ? field.describe(description) : field
}

const trilingual = (what: string) =>
  z.object({
    bangla: text(`${what}, in natural Bangla as spoken in Bangladesh.`),
    english: text(`${what}, in plain English.`),
    german: text(`${what}, in simple German (A2).`),
  })

const sentence = z.object({
  german: text('One German sentence of the letter, as it is written.'),
  english: text('The sentence in natural English.'),
  bangla: text('The sentence in natural Bangla as spoken in Bangladesh.'),
  phrases: z
    .array(z.object({ phrase: text('The key of an exam phrase from the list.'), text: text('The words of the sentence that are the phrase, copied exactly.') }))
    .optional()
    .describe('Exam phrases the sentence uses. Only where one really is used.'),
  variants: z
    .array(
      z
        .object({ options: z.array(text()).min(2).max(3).describe('Other ways to say it, that fit in the same place.'), text: text('A piece of the sentence, copied exactly, that can be said another way.') })
        .refine(({ options, text }) => !options.includes(text) && new Set(options).size === options.length, 'options must differ from the text and from each other'),
    )
    .max(2)
    .optional()
    .describe('None, one or two.'),
})

const sectionOf = <S extends z.ZodType>(sentence: S) => z.object({
  point: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  sentences: z.array(sentence).min(2).max(3).describe('Two or three sentences that answer the point at B1.'),
  a2: z.array(sentence).min(1).max(2).describe('The same point at A2: correct German, but thin.'),
  whyB1: trilingual('Why the B1 version earns more than the A2 version for this point, in one or two sentences'),
})

const letterOf = <S extends z.ZodType>(sentence: S) => z.object({
  title: text('A short German title that tells letters apart.'),
  topic: z.enum(examTopicKeys as [ExamTopic, ...ExamTopic[]]),
  register: z.enum(studyRegisters),
  situation: text('The task, as the candidate has it.'),
  points: z.array(text()).length(4).describe('The four points of the task, as the candidate has them.'),
  greeting: sentence,
  opening: z.array(sentence).min(1).max(2).describe('The sentences between the greeting and the first point.'),
  sections: z.array(sectionOf(sentence)).length(4).describe('One for each point, in order.'),
  closing: z.array(sentence).min(1).max(2),
  signOff: sentence,
  signature: text('An invented name.'),
  criteria: z.object({
    task: trilingual('Why this letter is B1 for the task: how the four points are dealt with'),
    communication: trilingual('Why this letter is B1 for communication: greeting, close, tone and links between sentences'),
    correctness: trilingual('Why this letter is B1 for correctness'),
    vocabulary: trilingual('Why this letter is B1 for vocabulary'),
  }),
  phraseTable: z.array(z.object({ purpose: z.enum(examPhrasePurposes), sentence: text('A whole sentence of the B1 letter, copied exactly (the command turns it into the id of the sentence), that uses a phrase for this purpose.') })),
})

/** The form of the answer of the letter step: a study letter without `id`, `order`, `audio` and `key`; the command fills those. */
export const letterSchema: z.ZodType<Draft> = letterOf(sentence)

/** A study letter as it is stored in the bundle (`study/<key>.json`). */
export const storedLetterSchema = letterOf(sentence.extend({ audio: text().optional(), id: text() })).extend({ key: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), order: z.number().int().positive() })

/** What was wrong with an answer, or with a letter, as data for the next request: never as part of the instructions. */
export const rewriteNote = (problems: readonly string[]): AiData => ({ name: 'problems', text: problems.map((problem) => `- ${problem}`).join('\n') })
