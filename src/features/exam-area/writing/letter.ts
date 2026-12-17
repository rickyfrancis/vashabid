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

/** Letters or digits, joined by what stands inside a word, a date or a time: *E-Mail*, *14.05.*, *geht's*. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:[-.:/'’][\p{L}\p{M}\p{N}]+)*/gu

export const countWords = (text: string): number => text.match(WORD)?.length ?? 0
export const isTooShort = (text: string): boolean => countWords(text) < MIN_WORDS

/** Postgres stores no NUL character. */
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max && !value.includes('\0')

/** What the browser sent, if it is a letter; nothing is cut off or tidied. */
export function parseLetter(value: unknown): Letter | null {
  const { plan, text } = (value ?? {}) as Partial<Letter>
  const { closing, greeting, points } = (plan ?? {}) as Partial<LetterPlan>
  if (!isText(text, MAX_TEXT_LENGTH) || !isText(closing, MAX_NOTE_LENGTH) || !isText(greeting, MAX_NOTE_LENGTH)) return null
  if (!Array.isArray(points) || points.length !== LETTER_POINTS || !points.every((point) => isText(point, MAX_NOTE_LENGTH))) return null
  return { plan: { closing, greeting, points: [...points] }, text }
}
