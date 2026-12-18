/** What a learner writes for a letter task: a short plan, then the text. */
export interface Letter {
  plan: LetterPlan
  text: string
}

export interface LetterPlan {
  closing: string
  greeting: string
  /** One note for each point of the task. */
  points: string[]
}

/** The exam gives every letter four points. */
export const LETTER_POINTS = 4
export const MAX_TEXT_LENGTH = 4_000
export const MAX_NOTE_LENGTH = 300

/** Under exam conditions: 30 minutes for the letter. */
export const EXAM_MINUTES = 30

/** With fewer words there is too little to judge, so nobody is asked to. The exam wants about 80. */
export const MIN_WORDS = 20

export const emptyPlan = (): LetterPlan => ({ closing: '', greeting: '', points: Array<string>(LETTER_POINTS).fill('') })

/** Letters or digits, joined by what stands inside a word (*E-Mail*, *geht's*), or inside a date, a time or a price. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:(?:[-'’]|(?<=\p{N})[.,:/](?=\p{N}))[\p{L}\p{M}\p{N}]+)*/gu

export const countWords = (text: string): number => text.match(WORD)?.length ?? 0
export const isTooShort = (text: string): boolean => countWords(text) < MIN_WORDS

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max

/**
 * Postgres stores neither a NUL character nor half of one that has two parts, as an emoji cut in the middle. Such a
 * character must not keep the whole letter from being saved, so a sign for "unknown" takes its place.
 */
export const storable = (text: string) => text.replace(/\p{Surrogate}/gu, '\uFFFD').replaceAll('\0', '\uFFFD')

/** What the browser sent, if it is a letter; nothing is cut off or tidied. */
export function parseLetter(value: unknown): Letter | null {
  const { plan, text } = (value ?? {}) as Partial<Letter>
  const { closing, greeting, points } = (plan ?? {}) as Partial<LetterPlan>
  if (!isText(text, MAX_TEXT_LENGTH) || !isText(closing, MAX_NOTE_LENGTH) || !isText(greeting, MAX_NOTE_LENGTH)) return null
  if (!Array.isArray(points) || points.length !== LETTER_POINTS || !points.every((point) => isText(point, MAX_NOTE_LENGTH))) return null
  return { plan: { closing: storable(closing), greeting: storable(greeting), points: points.map(storable) }, text: storable(text) }
}

/** Whether they say the same, also once one of them has been stored. */
export const isSameLetter = (a: Letter, b: Letter): boolean => partsOf(a) === partsOf(b)
const partsOf = ({ plan: { closing, greeting, points }, text }: Letter) => JSON.stringify([greeting, ...points, closing, text].map(storable))
