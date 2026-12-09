/**
 * Grammar exercises: what an exercise is, shared by the Wörter import, the
 * collection's validation and the exercise player. Pure, so it runs on the
 * server and in the browser alike.
 */

export const exerciseTypes = ['fill-in', 'multiple-choice', 'drag-text', 'mark-words'] as const
export type ExerciseType = (typeof exerciseTypes)[number]

export const exerciseTypeNames: Record<ExerciseType, string> = {
  'drag-text': 'Drag text',
  'fill-in': 'Fill in',
  'mark-words': 'Mark words',
  'multiple-choice': 'Multiple choice',
}

/** Exact: graded against the answer and its alternatives. Model answer: shown to compare, not graded. */
export const exerciseGradings = ['exact', 'model-answer'] as const
export type ExerciseGrading = (typeof exerciseGradings)[number]

export const exerciseGradingNames: Record<ExerciseGrading, string> = {
  exact: 'Exact',
  'model-answer': 'Model answer',
}

/**
 * One blank's answer and the alternatives also accepted (a fill-in or drag
 * text); the right option and other right options (multiple choice); a word
 * to mark, in the prompt's order (mark words).
 */
export interface ExerciseAnswer {
  alternatives: string[]
  answer: string
}

/** What an exercise needs to be played. */
export interface ExerciseContent {
  answers: readonly ExerciseAnswer[]
  exerciseType: ExerciseType
  grading: ExerciseGrading
  options: readonly string[]
  prompt: string
}

/** A blank in a prompt: three underscores or more (`___`, `__________`). */
const BLANK = /_{3,}/g

export type PromptPart = { kind: 'blank'; index: number } | { kind: 'text'; text: string }

/** The prompt as text and numbered blanks, in order. */
export function promptParts(prompt: string): PromptPart[] {
  const parts: PromptPart[] = []
  let last = 0
  let index = 0
  for (const match of prompt.matchAll(BLANK)) {
    if (match.index > last) parts.push({ kind: 'text', text: prompt.slice(last, match.index) })
    parts.push({ index: index++, kind: 'blank' })
    last = match.index + match[0].length
  }
  if (last < prompt.length) parts.push({ kind: 'text', text: prompt.slice(last) })
  return parts
}

export function blankCount(prompt: string): number {
  return [...prompt.matchAll(BLANK)].length
}

/** A word of a mark-words prompt, or the text between two words. */
export type PromptToken = { kind: 'gap'; text: string } | { index: number; kind: 'word'; text: string }

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

/** A mark-words prompt as numbered words and the text between them. */
export function promptTokens(prompt: string): PromptToken[] {
  const tokens: PromptToken[] = []
  let last = 0
  let index = 0
  for (const match of prompt.matchAll(WORD)) {
    if (match.index > last) tokens.push({ kind: 'gap', text: prompt.slice(last, match.index) })
    tokens.push({ index: index++, kind: 'word', text: match[0] })
    last = match.index + match[0].length
  }
  if (last < prompt.length) tokens.push({ kind: 'gap', text: prompt.slice(last) })
  return tokens
}

/**
 * Whether a mark-words exercise's words to mark occur in its prompt in the
 * order listed (Wörter lists them in the prompt's order, without places).
 */
export function wordsToMarkInOrder(prompt: string, answers: readonly ExerciseAnswer[]): boolean {
  const words = promptTokens(prompt).flatMap((token) => (token.kind === 'word' ? [token.text] : []))
  let from = 0
  for (const { answer } of answers) {
    const found = words.indexOf(answer, from)
    if (found === -1) return false
    from = found + 1
  }
  return true
}

/**
 * What keeps an exercise from being played, if anything: blanks and answers
 * that don't pair up, right options missing from the options, words to mark
 * missing from the prompt, a model answer on anything but a fill-in (the
 * player shows a model to compare only for free text).
 */
export function exerciseProblems(exercise: ExerciseContent): string[] {
  const { answers, exerciseType, grading, options, prompt } = exercise
  const problems: string[] = []
  if (answers.length === 0) problems.push('It has no answers.')
  if (grading === 'model-answer' && exerciseType !== 'fill-in') {
    problems.push(`Only a fill-in can have a model answer (this is a ${exerciseTypeNames[exerciseType].toLowerCase()}).`)
  }
  switch (exerciseType) {
    case 'drag-text':
    case 'fill-in': {
      const blanks = blankCount(prompt)
      if (blanks !== answers.length) {
        problems.push(`The prompt has ${blanks} blanks (___) but there are ${answers.length} answers.`)
      }
      if (exerciseType === 'drag-text') {
        const missing = answers
          .flatMap(({ alternatives, answer }) => [answer, ...alternatives])
          .filter((word) => !options.includes(word))
        if (missing.length > 0) problems.push(`These answers are not among the words to drag: ${missing.join(', ')}.`)
      }
      break
    }
    case 'multiple-choice': {
      if (answers.length > 1) problems.push('A multiple choice has one answer (list other right options as alternatives).')
      const missing = answers
        .flatMap(({ alternatives, answer }) => [answer, ...alternatives])
        .filter((option) => !options.includes(option))
      if (missing.length > 0) problems.push(`These answers are not among the options: ${missing.join(', ')}.`)
      if (options.length < 2) problems.push('A multiple choice needs at least two options.')
      break
    }
    case 'mark-words':
      if (answers.length > 0 && !wordsToMarkInOrder(prompt, answers)) {
        problems.push('The words to mark must appear in the prompt, in the prompt’s order.')
      }
      break
  }
  return problems
}
