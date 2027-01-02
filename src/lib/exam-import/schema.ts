import { z } from 'zod'

import {
  examPartKeys,
  examTaskLevels,
  examTopicKeys,
  formKeyPattern,
  practicePool,
  scriptRoles,
  scriptStages,
  voiceAgeGroups,
  voiceGenders,
  type ExamPart,
} from '@/features/exam/parts'
import { examPhrasePurposes, examPhraseRegisters } from '@/features/exam/phrases'

/**
 * The exam bundle's files, one schema per part of the exam: the number of
 * items and options, the fields a part has and no others. The document for
 * authors is `docs/exam-bundle.md`.
 */

/** German text; line breaks are kept, spaces around it are not. */
export const text = z.string().trim().min(1, 'is empty')

/** Lower case, digits and hyphens: a task's key, a speaker. */
export const name = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lower-case letters, digits and hyphens')

export const exactly = <Item extends z.ZodType>(item: Item, count: number, what: string) =>
  z.array(item).length(count, {
    error: ({ input }) => `must hold ${count} ${what}, holds ${(input as unknown[]).length}`,
  })

export const between = <Item extends z.ZodType>(item: Item, min: number, max: number, what: string) => {
  const error = ({ input }: { input?: unknown }) =>
    `must hold ${min} to ${max} ${what}, holds ${(input as unknown[]).length}`
  return z.array(item).min(min, { error }).max(max, { error })
}

export const topicIdeaMaxLength = 60

/** Where the idea for a topic came from (#282): a short name, shown to learners as it is. */
export const topicIdea = text
  .max(topicIdeaMaxLength, `must be ${topicIdeaMaxLength} characters at most`)
  .regex(/^[^\n\r\u2028\u2029]*$/, 'must be one line')
  .optional()

const explanation = z.strictObject({ english: text, german: text })

/** The grammar topic an item tests (#147), by Wörter's topic id, which is a grammar topic's import key. */
const grammarTopic = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be Wörter's id of a grammar topic, such as subordinate-clauses").optional()

const choice = z.strictObject({
  type: z.literal('choice'),
  prompt: text,
  options: exactly(text, 3, 'options'),
  answer: z.enum(['a', 'b', 'c']),
  explanation,
  grammarTopic,
})
const trueFalse = z.strictObject({
  type: z.literal('true-false'),
  prompt: text,
  answer: z.enum(['richtig', 'falsch']),
  explanation,
  grammarTopic,
})
const gap = choice.omit({ prompt: true })
const pair = z.tuple([trueFalse, choice], {
  error: ({ input }) =>
    Array.isArray(input) ? `must hold 2 items (true-false, then choice), holds ${input.length}` : undefined,
})

const transcript = z.strictObject({
  place: text,
  speakers: between(
    z.strictObject({ key: name, name: text, ageGroup: z.enum(voiceAgeGroups), gender: z.enum(voiceGenders) }),
    1,
    6,
    'speakers',
  ),
  turns: between(z.strictObject({ speaker: name, text }), 1, 60, 'turns'),
})

const textWithHeading = z.strictObject({ heading: text.optional(), body: text })
const oneText = exactly(textWithHeading, 1, 'text')

const script = between(
  z.strictObject({ stage: z.enum(scriptStages), role: z.enum(scriptRoles), text }),
  2,
  60,
  'lines',
)

const webLink = z.url({ protocol: /^https?$/, error: 'must be a web link' })

/** A picture of the folder with its credit, as an image's license needs one (`collections/Media.ts`). */
const photo = z.strictObject({
  file: z
    .string()
    .regex(
      /^photos\/[a-z0-9-]+\.(avif|jpe?g|png|webp)$/,
      'must be photos/ and a name of lower-case letters, digits and hyphens that ends in .avif, .jpg, .jpeg, .png or .webp',
    ),
  alt: text,
  credit: z.strictObject({
    attribution: text,
    licenseName: text,
    licenseUrl: webLink.optional(),
    sourceUrl: webLink.optional(),
  }),
})
export type ExamPhoto = z.infer<typeof photo>

const pool = z
  .string()
  .refine((value) => value === practicePool || formKeyPattern.test(value), 'must be "practice" or the key of a form ("form-1")')

const common = {
  key: name,
  title: text,
  topic: z.enum(examTopicKeys),
  level: z.enum(examTaskLevels),
  pool,
}
const optionalSituation = { situation: text.optional() }

const announcement = { ...common, ...optionalSituation, transcript, items: exactly(choice, 1, 'item') }
const conversation = { ...common, ...optionalSituation, transcript, items: pair }

/** `Photo`: what a task holds for its picture, a file in the folder or the id of a stored image. */
const taskSchema = <Photo extends z.ZodType>(photoSchema: Photo) =>
  z.discriminatedUnion(
    'part',
    [
      z.strictObject({ part: z.literal('hoeren-1'), ...announcement }),
      z.strictObject({ part: z.literal('hoeren-2'), ...announcement }),
      z.strictObject({ part: z.literal('hoeren-3'), ...conversation }),
      z.strictObject({
        part: z.literal('hoeren-4'),
        ...common,
        situation: text,
        transcript,
        statements: exactly(text, 6, 'statements'),
        example: z.strictObject({ speaker: name, answer: z.enum(['a', 'b', 'c', 'd', 'e', 'f']) }),
        items: exactly(
          z.strictObject({
            type: z.literal('match'),
            speaker: name,
            answer: z.enum(['a', 'b', 'c', 'd', 'e', 'f']),
            explanation,
            grammarTopic,
          }),
          3,
          'items',
        ),
      }),
      z.strictObject({
        part: z.literal('lesen-1'),
        ...common,
        ...optionalSituation,
        texts: oneText,
        items: exactly(choice, 5, 'items'),
      }),
      z.strictObject({
        part: z.literal('lesen-2'),
        ...common,
        ...optionalSituation,
        texts: exactly(textWithHeading, 8, 'ads'),
        items: exactly(
          z.strictObject({
            type: z.literal('match'),
            prompt: text,
            answer: z.enum(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x']),
            explanation,
            grammarTopic,
          }),
          5,
          'items',
        ),
      }),
      z.strictObject({ part: z.literal('lesen-3'), ...common, ...optionalSituation, texts: oneText, items: pair }),
      z.strictObject({
        part: z.literal('lesen-4'),
        ...common,
        ...optionalSituation,
        texts: oneText,
        items: exactly(trueFalse, 3, 'items'),
      }),
      z.strictObject({
        part: z.literal('lesen-5'),
        ...common,
        ...optionalSituation,
        texts: oneText,
        items: exactly(gap, 6, 'items'),
      }),
      z.strictObject({
        part: z.literal('schreiben'),
        ...common,
        situation: text,
        points: exactly(text, 4, 'points'),
        modelAnswer: text,
        explanation,
        topicIdea,
      }),
      z.strictObject({ part: z.literal('sprechen-1'), ...common, points: between(text, 4, 10, 'points'), script }),
      z.strictObject({ part: z.literal('sprechen-2'), ...common, photo: photoSchema, script }),
      z.strictObject({
        part: z.literal('sprechen-3'),
        ...common,
        situation: text,
        points: between(text, 3, 8, 'points'),
        script,
      }),
    ],
    {
      error: ({ input }) =>
        input !== null && typeof input === 'object' ? `must be one of ${examPartKeys.join(', ')}` : undefined,
    },
  )

const fileSchema = taskSchema(photo)
const storedSchema = taskSchema(z.number())

/** A task as its file in the exam bundle holds it. */
export type ExamTaskFile = z.infer<typeof fileSchema>
/** The same with the id of its stored picture: what the import writes and an editor's version must still be. */
export type StoredExamTask = z.infer<typeof storedSchema>

const formSchema = z.strictObject({
  key: z.string().regex(formKeyPattern, 'must be "form-" and a number'),
  title: text,
  tasks: z.array(name).min(1, 'is empty'),
})
/** A practice exam as its file holds it: the keys of its tasks, in exam order. */
export type ExamFormFile = z.infer<typeof formSchema>

/** What is wrong, and where: `items[1].options`. */
export interface Problem {
  field: string
  message: string
}

export type Checked<T> = { problems: Problem[] } | { value: T }

const fieldOf = (keys: readonly PropertyKey[]) =>
  keys.reduce<string>(
    (path, key) => (typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${String(key)}` : String(key)),
    '',
  )

export function parsed<T>(schema: z.ZodType<T>, value: unknown): Checked<T> {
  const result = schema.safeParse(value, { error: ({ input }) => (input === undefined ? 'is missing' : undefined) })
  if (result.success) return { value: result.data }
  return { problems: result.error.issues.map(({ message, path }) => ({ field: fieldOf(path), message })) }
}

/** The speaking steps of a part: each needs words for the examiner and for the partner. */
const stagesOf: Partial<Record<ExamPart, readonly (typeof scriptStages)[number][]>> = {
  'sprechen-1': ['1A', '1B'],
  'sprechen-2': ['2A', '2B'],
  'sprechen-3': ['3'],
}

/** What one field alone does not show: names, gaps and answers that must fit together. */
function contradictions(task: ExamTaskFile | StoredExamTask): Problem[] {
  const problems: Problem[] = []

  if ('transcript' in task) {
    const speakers = task.transcript.speakers.map(({ key }) => key)
    const known = (speaker: string, field: string) => {
      if (!speakers.includes(speaker)) {
        problems.push({ field, message: `names "${speaker}", who is not among the speakers` })
      }
    }
    speakers.forEach((speaker, index) => {
      if (speakers.indexOf(speaker) < index) {
        problems.push({ field: `transcript.speakers[${index}].key`, message: `repeats the speaker "${speaker}"` })
      }
    })
    task.transcript.turns.forEach(({ speaker }, index) => known(speaker, `transcript.turns[${index}].speaker`))
    speakers.forEach((key, index) => {
      if (!task.transcript.turns.some(({ speaker }) => speaker === key)) {
        problems.push({ field: `transcript.speakers[${index}]`, message: 'has no turn' })
      }
    })
    if (task.part === 'hoeren-4') {
      known(task.example.speaker, 'example.speaker')
      const asked = new Set([task.example.speaker])
      task.items.forEach(({ speaker }, index) => {
        known(speaker, `items[${index}].speaker`)
        if (asked.has(speaker)) problems.push({ field: `items[${index}].speaker`, message: `repeats the speaker "${speaker}"` })
        asked.add(speaker)
      })
      // The page calls them Person 1, 2, 3, as they are heard after the example.
      const firstTurn = (speaker: string) => task.transcript.turns.findIndex((turn) => turn.speaker === speaker)
      if (asked.size === task.items.length + 1 && [...asked].every((speaker) => firstTurn(speaker) >= 0)) {
        task.items.forEach(({ speaker }, index) => {
          if (firstTurn(speaker) > firstTurn(index === 0 ? task.example.speaker : task.items[index - 1].speaker)) return
          problems.push({
            field: `items[${index}].speaker`,
            message: index === 0 ? 'speaks before the person of the example: the example is heard first' : 'speaks before the person of the item before it: the items follow the order the people speak in',
          })
        })
      }
    }
  }

  if ('items' in task) {
    task.items.forEach((item, index) => {
      if (!('options' in item)) return
      item.options.forEach((option, place) => {
        if (item.options.indexOf(option) < place) {
          problems.push({ field: `items[${index}].options[${place}]`, message: `repeats the option "${option}"` })
        }
      })
    })
  }

  if (task.part === 'hoeren-4' || task.part === 'lesen-2') {
    const taken = new Set<string>(task.part === 'hoeren-4' ? [task.example.answer] : [])
    task.items.forEach(({ answer }, index) => {
      if (answer !== 'x' && taken.has(answer)) {
        problems.push({ field: `items[${index}].answer`, message: `repeats the answer "${answer}"` })
      }
      taken.add(answer)
    })
  }
  if (task.part === 'lesen-2') {
    const none = task.items.filter(({ answer }) => answer === 'x').length
    if (none !== 1) problems.push({ field: 'items', message: `must hold one item with the answer "x", holds ${none}` })
  }

  if (task.part === 'lesen-5') {
    const gaps = [...task.texts[0].body.matchAll(/\{\{(.*?)\}\}/g)].map(([, number]) => number)
    if (gaps.join() !== '1,2,3,4,5,6') {
      problems.push({ field: 'texts[0].body', message: 'must hold the gaps {{1}} to {{6}}, each once and in order' })
    }
  }

  if ('script' in task) {
    const stages = stagesOf[task.part] ?? []
    task.script.forEach(({ stage }, index) => {
      if (!stages.includes(stage)) {
        problems.push({ field: `script[${index}].stage`, message: `must be one of ${stages.join(', ')}` })
      }
    })
    for (const stage of stages) {
      for (const role of scriptRoles) {
        if (!task.script.some((line) => line.stage === stage && line.role === role)) {
          problems.push({ field: 'script', message: `has no line of the ${role} for ${stage}` })
        }
      }
    }
  }
  return problems
}

function checked<T extends ExamTaskFile | StoredExamTask>(schema: z.ZodType<T>, value: unknown): Checked<T> {
  const result = parsed(schema, value)
  if ('problems' in result) return result
  const problems = contradictions(result.value)
  return problems.length > 0 ? { problems } : result
}

export const checkExamTask = (value: unknown): Checked<ExamTaskFile> => checked(fileSchema, value)
export const checkStoredExamTask = (value: unknown): Checked<StoredExamTask> => checked(storedSchema, value)
export const checkExamForm = (value: unknown): Checked<ExamFormFile> => parsed(formSchema, value)

/** An exam phrase (#147): one entry of a list in the bundle's `phrases/` folder. */
const phraseSchema = z.strictObject({
  key: name,
  purpose: z.enum(examPhrasePurposes),
  german: text,
  english: text,
  register: z.enum(examPhraseRegisters),
  example: text,
})
export type ExamPhraseFile = z.infer<typeof phraseSchema>

export const checkExamPhrase = (value: unknown): Checked<ExamPhraseFile> => parsed(phraseSchema, value)
