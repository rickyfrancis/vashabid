import { acceptedLetters } from './table'

/**
 * The exam's rule for marking the answer sheet (#256), pure: one box is crossed; to change the answer, the wrong box is
 * filled in in full and another one crossed. A filled box can not be used again, except that a change can be undone for
 * a few seconds: the page keeps the mark as it was and sends it again.
 */
export interface Mark {
  /** The crossed box; null where none is. */
  answer: null | string
  /** The boxes filled in, in the sheet's order. */
  filled: readonly string[]
  /** The learner's flag: answered, but not sure. */
  unsure: boolean
  /** Seconds into the video of the test when the box was crossed (#257); left out where its player was not running. */
  videoAt?: number
}

export const unmarked: Mark = { answer: null, filled: [], unsure: false }

/** How long a change can be undone. */
export const UNDO_MS = 5000

/** More than any video is long, in seconds. */
const MAX_VIDEO_SECONDS = 24 * 60 * 60

/** A mark with its moment in the video, where one is known. */
const at = (mark: Omit<Mark, 'videoAt'>, videoAt: unknown): Mark =>
  Number.isInteger(videoAt) && Number(videoAt) >= 0 && Number(videoAt) <= MAX_VIDEO_SECONDS ? { ...mark, videoAt: Number(videoAt) } : mark

export type BoxState = 'crossed' | 'empty' | 'filled'

export const boxState = ({ answer, filled }: Mark, letter: string): BoxState => (filled.includes(letter) ? 'filled' : answer === letter ? 'crossed' : 'empty')

/** The boxes of a question in the sheet's order. */
const inOrder = (number: number, letters: readonly string[]) => acceptedLetters(number).filter((letter) => letters.includes(letter))

/**
 * A tap on a box: it is crossed, and the box crossed before is filled in. A tap on the crossed box fills it in. Null
 * where nothing happens: a filled box, or a box the question does not have. `videoAt`: the moment of the video at the
 * tap; null where no video is running, and then the mark keeps the moment it had.
 */
export function tapBox(number: number, mark: Mark, letter: string, videoAt: null | number = null): Mark | null {
  if (!acceptedLetters(number).includes(letter) || mark.filled.includes(letter)) return null
  const filled = mark.answer === null ? mark.filled : inOrder(number, [...mark.filled, mark.answer])
  return at({ answer: mark.answer === letter ? null : letter, filled, unsure: mark.unsure }, videoAt ?? mark.videoAt)
}

/**
 * A mark as the browser sends it, or null where it has not the shape the pen makes: letters of that question only, no
 * box both crossed and filled. What happened before is not checked.
 */
export function cleanMark(number: number, sent: unknown): Mark | null {
  const letters = acceptedLetters(number)
  if (letters.length === 0 || typeof sent !== 'object' || sent === null) return null
  const { answer, filled, unsure, videoAt } = sent as Partial<Mark>
  const isLetter = (value: unknown) => typeof value === 'string' && letters.includes(value)
  if (answer !== null && !isLetter(answer)) return null
  if (!Array.isArray(filled) || !filled.every(isLetter) || new Set(filled).size !== filled.length) return null
  if ((answer !== null && filled.includes(answer as string)) || typeof unsure !== 'boolean') return null
  return at({ answer: answer ?? null, filled: inOrder(number, filled), unsure }, videoAt)
}
