import { examPartKeys, partRules, practicePool, type ExamPart } from '@/features/exam/parts'
import type { ExamTaskFile, Problem } from './schema'
import type { ExamPhraseFile } from './schema'
import { everySentence, letterTexts, studyLetterWords, studyWords, type StudyLetterFile } from './study-schema'

/**
 * What the checker warns of in tasks that are right in form: texts of an
 * unusual length, right answers that sit in one place, and duplicates.
 */

type Warning = Partial<Problem> & {
  /** The task, or the form; none for a warning on a whole part and pool. */
  key?: string
  message: string
}

/** A task's German texts, each with its field. */
function textsOf(task: ExamTaskFile): { field: string; text: string }[] {
  switch (task.part) {
    case 'hoeren-1':
    case 'hoeren-2':
    case 'hoeren-3':
      return [{ field: 'transcript', text: task.transcript.turns.map(({ text }) => text).join(' ') }]
    case 'hoeren-4':
      // Each opinion on its own: everything one speaker says.
      return task.transcript.speakers.map(({ key }, index) => ({
        field: `transcript.speakers[${index}]`,
        text: task.transcript.turns.filter(({ speaker }) => speaker === key).map(({ text }) => text).join(' '),
      }))
    case 'lesen-1':
    case 'lesen-2':
    case 'lesen-3':
    case 'lesen-4':
    case 'lesen-5':
      return task.texts.map(({ body }, index) => ({ field: `texts[${index}]`, text: body }))
    case 'schreiben':
      return [{ field: 'modelAnswer', text: task.modelAnswer }]
    default:
      return []
  }
}

/** What must not come twice: the texts, the writing or planning situation, the photo. */
function uniqueOf(task: ExamTaskFile): { field: string; text: string }[] {
  if (task.part === 'sprechen-2') return [{ field: 'photo.file', text: task.photo.file }]
  if (task.part === 'sprechen-3' || task.part === 'schreiben') {
    return [{ field: 'situation', text: task.situation }, ...textsOf(task)]
  }
  return textsOf(task)
}

/** The questions of a task that must not come twice; a gap and an opinion have none of their own. */
function questionsOf(task: ExamTaskFile): { field: string; text: string }[] {
  if (!('items' in task)) return []
  return task.items.flatMap((item, index) =>
    'prompt' in item
      ? [{ field: `items[${index}]`, text: [item.prompt, ...('options' in item ? [...item.options].sort() : [])].join(' | ') }]
      : [],
  )
}

export const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

/** A text without what hides a duplicate: capitals, punctuation, spacing. */
export const normalised = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, ' ').trim()

function lengthWarnings(task: ExamTaskFile): Warning[] {
  const limits = partRules(task.part).words
  if (!limits) return []
  return textsOf(task).flatMap(({ field, text }) => {
    const count = words(text)
    return count < limits.min || count > limits.max
      ? [{ field, key: task.key, message: `has ${count} words, usually ${limits.min} to ${limits.max}` }]
      : []
  })
}

/** Per kind of item: its answers, how many of one are too many, and from how many items on a single task is judged. */
const balance = {
  choice: { answers: ['a', 'b', 'c'], inTask: 5, most: 0.6, of: 'with three options' },
  'true-false': { answers: ['richtig', 'falsch'], inTask: 3, most: 0.7, of: 'of richtig/falsch items' },
} as const
type BalancedType = keyof typeof balance
/** From how many items on the right answers of a whole part and pool, or of a whole form, are judged, and a missing one is noticed. */
const ITEMS_IN_POOL = 6
const ITEMS_FOR_EVERY_ANSWER = 10

const answersOf = (task: ExamTaskFile, type: BalancedType): string[] =>
  'items' in task ? task.items.filter((item) => item.type === type).map(({ answer }) => answer) : []

function unbalanced(type: BalancedType, given: string[], what = ''): string[] {
  const { answers, most } = balance[type]
  const count = (answer: string) => given.filter((other) => other === answer).length
  const tooOften = answers.filter((answer) => count(answer) / given.length > most)
  if (tooOften.length > 0) return tooOften.map((answer) => `${count(answer)} of ${given.length} right answers ${what}are "${answer}"`)
  if (given.length < ITEMS_FOR_EVERY_ANSWER) return []
  return answers
    .filter((answer) => count(answer) === 0)
    .map((answer) => `none of ${given.length} right answers ${what}is "${answer}"`)
}

function balanceWarnings(tasks: readonly ExamTaskFile[]): Warning[] {
  const types = Object.keys(balance) as BalancedType[]
  const warnings: Warning[] = tasks.flatMap((task) =>
    types.flatMap((type) => {
      const given = answersOf(task, type)
      if (given.length < balance[type].inTask) return []
      return unbalanced(type, given).map((message) => ({ field: 'items', key: task.key, message }))
    }),
  )
  const groups = new Map<string, { part: ExamPart; pool: string; tasks: ExamTaskFile[] }>()
  for (const task of tasks) {
    const group = groups.get(`${task.part} ${task.pool}`) ?? { part: task.part, pool: task.pool, tasks: [] }
    group.tasks.push(task)
    groups.set(`${task.part} ${task.pool}`, group)
  }
  for (const { part, pool, tasks: group } of groups.values()) {
    // One task on its own is judged above.
    if (group.length < 2) continue
    for (const type of types) {
      const given = group.flatMap((task) => answersOf(task, type))
      if (given.length < ITEMS_IN_POOL) continue
      warnings.push(...unbalanced(type, given).map((message) => ({ message: `${part} in ${pool}: ${message}` })))
    }
  }
  return [...warnings, ...formBalanceWarnings(tasks)]
}

/** Whether a part's items in one pool are judged on their own: in a task, or over all its tasks. */
const judgedAlone = (type: BalancedType, inTasks: readonly string[][]) =>
  inTasks.some((given) => given.length >= balance[type].inTask) || inTasks.flat().length >= ITEMS_IN_POOL

/**
 * Each practice exam over several parts: most have too few items to be
 * judged on their own. Those are judged together, and then all parts, so
 * that a balanced long part doesn't hide the short ones.
 */
function formBalanceWarnings(tasks: readonly ExamTaskFile[]): Warning[] {
  const forms = new Set(tasks.map(({ pool }) => pool).filter((pool) => pool !== practicePool))
  return [...forms].flatMap((key) =>
    (Object.keys(balance) as BalancedType[]).flatMap((type) => {
      const parts = examPartKeys
        .map((part) => ({
          inTasks: tasks.filter((task) => task.pool === key && task.part === part).map((task) => answersOf(task, type)),
          part,
        }))
        .filter(({ inTasks }) => inTasks.flat().length > 0)
      const few = parts.filter(({ inTasks }) => !judgedAlone(type, inTasks))
      const judge = (group: typeof parts, where: string): Warning[] => {
        const given = group.flatMap(({ inTasks }) => inTasks.flat())
        // One part on its own is judged above.
        if (group.length < 2 || given.length < ITEMS_IN_POOL) return []
        return unbalanced(type, given, `${balance[type].of} `).map((message) => ({
          field: 'tasks',
          key,
          message: `over ${where}, ${message}`,
        }))
      }
      return [
        ...(few.length < parts.length
          ? judge(few, `the parts with few such items (${few.map(({ part }) => part).join(', ')})`)
          : []),
        ...judge(parts, 'all parts'),
      ]
    }),
  )
}

function duplicateWarnings(tasks: readonly ExamTaskFile[]): Warning[] {
  const seen = new Map<string, string>()
  return tasks.flatMap((task) =>
    [...uniqueOf(task), ...questionsOf(task)].flatMap(({ field, text }) => {
      const same = normalised(text)
      const first = seen.get(same)
      if (first === undefined) seen.set(same, task.key)
      return first === undefined ? [] : [{ field, key: task.key, message: `is the same as in ${first}` }]
    }),
  )
}

export function contentWarnings(tasks: readonly ExamTaskFile[]): Warning[] {
  return [...tasks.flatMap(lengthWarnings), ...balanceWarnings(tasks), ...duplicateWarnings(tasks)]
}

type StudyWarning = Warning & { key: string }

/**
 * What the checker warns of in study letters that are right in form (#193): a length outside 100 to 140 words, a
 * situation that a letter task or another study letter has, and words that are not on the exam word list, where a list
 * is given (by their lower-case form: a list holds lemmas, so an inflected form shows too).
 */
export function studyWarnings(
  letters: readonly StudyLetterFile[],
  tasks: readonly ExamTaskFile[],
  phrases: readonly ExamPhraseFile[],
  wordList?: ReadonlySet<string>,
): StudyWarning[] {
  const registerOf = new Map(phrases.map(({ key, register }) => [key, register]))
  const ranked = [...letters].sort((a, b) => a.order - b.order)
  const seen = new Map<string, string>()
  for (const task of tasks) if (task.part === 'schreiben') seen.set(normalised(task.situation), task.key)
  return letters.flatMap((letter) => {
    const warnings: StudyWarning[] = []
    const count = studyLetterWords(letter)
    if (count < studyWords.warnBelow || count > studyWords.warnAbove) {
      warnings.push({ key: letter.key, message: `has ${count} words, usually ${studyWords.warnBelow} to ${studyWords.warnAbove}` })
    }
    const rank = ranked.indexOf(letter) + 1
    if (letter.order !== rank) {
      warnings.push({
        field: 'order',
        key: letter.key,
        message: `is ${letter.order}, but the orders of the study letters must run 1 to ${letters.length} without gaps: this one would be ${rank}`,
      })
    }

    // Formal and semi-formal letters take formal phrases, informal ones informal phrases; `both` fits every letter.
    const wanted = letter.register === 'informal' ? 'informal' : 'formal'
    for (const { field, sentence } of everySentence(letter)) {
      sentence.phrases?.forEach(({ phrase }, index) => {
        const register = registerOf.get(phrase)
        if (register === undefined || register === 'both' || register === wanted) return
        warnings.push({
          field: `${field}.phrases[${index}].phrase`,
          key: letter.key,
          message: `links "${phrase}", a phrase for ${register} letters, in ${letter.register === 'informal' ? 'an' : 'a'} ${letter.register} letter`,
        })
      })
    }

    const same = normalised(letter.situation)
    const first = seen.get(same)
    if (first === undefined) seen.set(same, letter.key)
    else warnings.push({ field: 'situation', key: letter.key, message: `is the same as in ${first}` })

    if (wordList) {
      const off = new Map<string, string>()
      for (const word of letterTexts(letter).join(' ').split(/[^\p{L}\p{N}ß-]+/u)) {
        const lower = word.toLowerCase()
        if (/\p{L}/u.test(word) && !wordList.has(lower) && !off.has(lower)) off.set(lower, word)
      }
      if (off.size > 0) {
        const shown = [...off.values()].slice(0, 12).join(', ')
        const more = off.size > 12 ? ` and ${off.size - 12} more` : ''
        warnings.push({ field: 'german', key: letter.key, message: `has words that are not on the exam word list: ${shown}${more}` })
      }
    }
    return warnings
  })
}
