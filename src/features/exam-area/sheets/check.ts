import { areaLevel, type ExamLevel } from '@/features/exam/scoring'
import type { KeptAnswers } from '../item-tasks/rules'
import { acceptedLetters, questionOf, questionsOf, sheetAreas, sheetQuestions, type SheetArea, type SheetPart } from './table'

/**
 * Checking and scoring an answer sheet (#256), pure. A test from outside has no key at first: the learner checks their
 * answers against the source's solutions, and so the site learns the key, with which a repeat scores itself.
 *
 * ## An older statement and a newer key
 *
 * A statement can be older than the key it meets: stored with a sheet, shown on a page loaded before the key changed, or
 * sent by a request that arrives late. Two things hold, whatever the order: no point that nobody confirmed, and no key
 * entry that the learner's latest word contradicts. So:
 *
 * - What the key contradicts is taken from a stored statement for good, so that it does not come back when the key
 *   forgets: a right letter it calls wrong (`standingOf`), in open checks (`standingSaid`, also for what arrives now) and
 *   in finished sheets (`regrade`); and on a finished sheet the confirmation of an answer it calls wrong.
 * - A finished sheet has a point only where the key has the letter, or the sheet was said to be right. So a check stores
 *   "not confirmed" for what the key decided (`endCheck`), which holds when the key forgets.
 * - A check ends only if its page asked about every question that is open now. What the page asked and the key has
 *   settled since counts as said only where both say the same.
 * - A correction is made on a result that is seen, and may overturn the key. Its page sends only what differs from what
 *   it shows, so that nothing older than the key is said again by the way. With each statement it sends the right letter
 *   it showed: taking a right letter off takes back that one, never one that the key has learned since.
 *
 * The key keeps no times: a statement is measured against what the key says when the statement meets it.
 */

/** What is known of one question of a test: its right letter, or letters known to be wrong. */
export type KeyEntry = { right: string } | { wrong: readonly string[] }
/** By number. */
export type AnswerKey = Record<string, KeyEntry>

/** The crossed letter of each question, by number; null or missing where none is. */
export type SheetAnswers = Record<string, null | string>

/** What the learner said of one question in a check: whether their answer was wrong, and then the right letter. */
export interface Statement {
  right: null | string
  wrong: boolean
}
/** By number. */
export type Said = Record<string, Statement>

/** Whether an answer is right, wrong, or for the learner to say. An empty one is wrong. */
export function judge(answer: null | string | undefined, entry: KeyEntry | undefined): 'ask' | 'right' | 'wrong' {
  if (!answer) return 'wrong'
  if (!entry) return 'ask'
  if ('right' in entry) return entry.right === answer ? 'right' : 'wrong'
  return entry.wrong.includes(answer) ? 'wrong' : 'ask'
}

/** The right letter a statement names, unless the key calls it wrong: then the statement is the older word. */
const namedRight = (said: Statement | undefined, entry: KeyEntry | undefined): null | string => (said?.right && judge(said.right, entry) !== 'wrong' ? said.right : null)

/** A statement as it stands under the key, without what the key contradicts; the same one where that is nothing. */
function standingOf(answer: null | string | undefined, entry: KeyEntry | undefined, said: Statement): Statement {
  if (said.wrong) return said.right && !namedRight(said, entry) ? { right: null, wrong: true } : said
  return judge(answer, entry) === 'wrong' ? { right: null, wrong: true } : said
}

/**
 * What is kept of the statements of an open check under the key. One that loses something counts as said just after it
 * was: the page that sent it then has its answer from the server, and does not send it again.
 */
export function standingSaid(answers: SheetAnswers, key: AnswerKey, { answeredAt, answers: said }: KeptAnswers<null | Statement>): KeptAnswers<null | Statement> {
  const kept = { answeredAt: { ...answeredAt }, answers: { ...said } }
  for (const [number, statement] of Object.entries(said)) {
    if (!statement) continue
    const standing = standingOf(answers[number], key[number], statement)
    if (standing === statement) continue
    kept.answers[number] = standing
    kept.answeredAt[number] = (answeredAt[Number(number)] ?? 0) + 1
  }
  return kept
}

/** Of richtig and falsch, the one that is not this letter. */
export const otherOf = (number: number, letter: string) => acceptedLetters(number).find((each) => each !== letter)!

/**
 * A learner's statement as their sheet keeps it. To say that a richtig or falsch answer was wrong is to say that the
 * other was right: with that letter on it, it is known also where no key holds it, and a statement without one is only
 * that nothing was confirmed (#261).
 */
const withOther = (number: number, answer: null | string | undefined, said: Statement): Statement =>
  said.wrong && !said.right && answer && questionOf(number)?.kind === 'rf' ? { right: otherOf(number, answer), wrong: true } : said

/** What a check shows of a question. `asked`: the learner says whether it is wrong. */
export interface Verdict extends Statement {
  asked: boolean
}

export function verdictOf(answer: null | string | undefined, entry: KeyEntry | undefined, said?: Statement): Verdict {
  const judged = judge(answer, entry)
  if (judged === 'right') return { asked: false, right: null, wrong: false }
  const named = said?.wrong ? namedRight(said, entry) : null
  if (judged === 'ask') return { asked: true, right: named, wrong: said?.wrong === true }
  const known = entry && 'right' in entry ? entry.right : null
  return { asked: false, right: known ?? named, wrong: true }
}

/** The key with what these statements teach. A later statement of the same question takes the place of an earlier one. */
function teach(key: AnswerKey, answers: SheetAnswers, said: Said): AnswerKey {
  const learned = { ...key }
  for (const [number, { right, wrong }] of Object.entries(said)) {
    const answer = answers[number] ?? null
    if (!wrong) {
      if (answer) learned[number] = { right: answer }
    } else if (right && right !== answer) {
      learned[number] = { right }
    } else {
      // A right letter that was said before is taken back; what is known to be wrong stays.
      const before = key[number] && 'wrong' in key[number] ? key[number].wrong : []
      const known = acceptedLetters(Number(number)).filter((letter) => letter === answer || before.includes(letter))
      // Of richtig and falsch, the other one follows.
      if (questionOf(Number(number))?.kind === 'rf' && known.length === 1) learned[number] = { right: otherOf(Number(number), known[0]) }
      else if (known.length > 0) learned[number] = { wrong: known }
      else delete learned[number]
    }
  }
  return learned
}

/** The numbers a check asks about with this key: those its page leaves to the learner. */
export function asksOf(parts: readonly SheetPart[], answers: SheetAnswers, key: AnswerKey): number[] {
  return questionsOf(parts).flatMap(({ number }) => (judge(answers[number], key[number]) === 'ask' ? [number] : []))
}

/**
 * Ends a check: an answer left as right makes its letter the key, and so does a right letter that was given. `said` is
 * what this sheet keeps: every asked question's statement, the right letters given where the answer was wrong anyway,
 * and for every other answer the key decided that nothing was confirmed of it (`wrong`). The key may forget a letter
 * that a correction takes back, and the sheet must then not count as right what nobody confirmed. Those teach nothing.
 *
 * `asked` are the numbers the page left to the learner. Null, and nothing is settled, where another is open by now: the
 * page showed an older key.
 */
export function endCheck(parts: readonly SheetPart[], answers: SheetAnswers, key: AnswerKey, said: Said, asked: readonly number[]): null | { key: AnswerKey; said: Said } {
  if (asksOf(parts, answers, key).some((number) => !asked.includes(number))) return null
  const kept: Said = {}
  const unconfirmed: Said = {}
  for (const { number } of questionsOf(parts)) {
    const entry = key[number]
    const given = said[number]
    const { asked: isOpen, right, wrong } = verdictOf(answers[number], entry, given)
    if (isOpen) kept[number] = withOther(number, answers[number], { right, wrong })
    else if (wrong && right && !(entry && 'right' in entry)) kept[number] = { right, wrong }
    // Asked on the page and left right, and the key has come to say the same meanwhile: the learner said so too.
    else if (!wrong && !given?.wrong && asked.includes(number)) kept[number] = { right: null, wrong: false }
    else if (answers[number]) unconfirmed[number] = { right: null, wrong: true }
  }
  return { key: teach(key, answers, kept), said: { ...unconfirmed, ...kept } }
}

/** Right or not, by number, for the questions of the sheet: what the key says goes before what the sheet says. */
export function resultsOf(parts: readonly SheetPart[], answers: SheetAnswers, key: AnswerKey, said: Said): Record<string, boolean> {
  return Object.fromEntries(
    questionsOf(parts).map(({ number }) => {
      const judged = judge(answers[number], key[number])
      return [number, judged === 'ask' ? !said[number]?.wrong : judged === 'right']
    }),
  )
}

/** What a finished sheet scores with the key as it is now, and what it keeps of its statements under that key. */
export function regrade(parts: readonly SheetPart[], answers: SheetAnswers, key: AnswerKey, said: Said): { results: Record<string, boolean>; said: Said } {
  const standing = Object.fromEntries(Object.entries(said).map(([number, statement]) => [number, standingOf(answers[number], key[number], statement)]))
  return { results: resultsOf(parts, answers, key, standing), said: standing }
}

/** A question of a finished sheet, as it is shown: what the statement would be that says what is there. */
export function shownOf(answer: null | string | undefined, result: boolean, entry: KeyEntry | undefined, said?: Statement): Statement {
  if (result) return { right: null, wrong: false }
  const known = entry && 'right' in entry ? entry.right : namedRight(said, entry)
  return { right: known === answer ? null : known, wrong: true }
}

/** A statement of a correction. `showed`: the right letter its page showed, null where it showed none. */
export interface Correction extends Statement {
  showed?: null | string
}

/** A finished check with other statements: only those that say something else than what is shown teach the key anew. */
export function correctCheck(parts: readonly SheetPart[], answers: SheetAnswers, key: AnswerKey, said: Said, sent: Record<string, Correction>): { key: AnswerKey; said: Said } {
  const results = resultsOf(parts, answers, key, said)
  const changed: Said = {}
  /** What of the changes the key learns from. */
  const taught: Said = {}
  for (const { number } of questionsOf(parts)) {
    const statement = sent[number]
    if (!statement) continue
    const shown = shownOf(answers[number], results[number], key[number], said[number])
    if (statement.wrong === shown.wrong && (!statement.wrong || statement.right === shown.right)) continue
    const { showed, ...now } = statement
    changed[number] = withOther(number, answers[number], now)
    // "Wrong, and no right letter" from a page that did not show the letter the key has: that one was not taken back. Where
    // the key's letter is the answer itself, the page is older if it showed a letter; if it showed none, it showed the
    // answer as right, and the cross is new.
    const entry = key[number]
    const known = entry && 'right' in entry ? entry.right : null
    const isOlder = now.wrong && !now.right && showed !== undefined && known !== null && known !== showed && (showed !== null || known !== answers[number])
    if (!isOlder) taught[number] = now
  }
  return { key: teach(key, answers, taught), said: { ...said, ...changed } }
}

/** A statement as the browser sends it, or null where it is none of that question. */
export function cleanStatement(number: number, sent: unknown): null | Statement {
  const letters = acceptedLetters(number)
  if (letters.length === 0 || typeof sent !== 'object' || sent === null) return null
  const { right, wrong } = sent as Partial<Statement>
  if (typeof wrong !== 'boolean' || (right !== null && !(typeof right === 'string' && letters.includes(right)))) return null
  return { right: wrong ? right : null, wrong }
}

export interface SheetScore {
  areas: { area: SheetArea; right: number; total: number }[]
  /** The level of Hören and Lesen: only when all 45 questions were done. */
  level: ExamLevel | null
  right: number
  teile: { area: SheetArea; right: number; teil: number; total: number }[]
  total: number
}

/** The points of each Teil, each area and all, of the parts of a sheet. */
export function scoreOf(parts: readonly SheetPart[], results: Record<string, boolean>): SheetScore {
  const questions = questionsOf(parts)
  const count = (of: typeof questions) => ({ right: of.filter(({ number }) => results[number] === true).length, total: of.length })
  const teile = sheetQuestions
    .filter((question, at) => parts.includes(question.part) && sheetQuestions[at - 1]?.part !== question.part)
    .map(({ area, part, teil }) => ({ area, teil, ...count(questions.filter((each) => each.part === part)) }))
  const areas = sheetAreas.map((area) => ({ area, ...count(questions.filter((each) => each.area === area)) })).filter(({ total }) => total > 0)
  const all = count(questions)
  return { areas, level: all.total === sheetQuestions.length ? areaLevel('hoeren-lesen', all.right) : null, teile, ...all }
}

/** The points of Hören and Lesen a sheet is kept with: only where all 45 were done. */
export function pointsOf(parts: readonly SheetPart[], results: Record<string, boolean>): null | number {
  const { right, total } = scoreOf(parts, results)
  return total === sheetQuestions.length ? right : null
}

/**
 * Which try a sheet is of its test: 1 where no earlier finished sheet of the learner shares a Teil, else one more than
 * the highest among those that do. So Hören today and Lesen tomorrow from one test are both first tries. Schreiben
 * (`letter`, #260) is shared as a Teil is.
 */
export function attemptNumberFor(
  parts: readonly SheetPart[],
  earlier: readonly { attemptNumber: number; letter?: boolean; parts: readonly SheetPart[] }[],
  letter = false,
): number {
  const shares = (sheet: (typeof earlier)[number]) => (letter && sheet.letter === true) || sheet.parts.some((part) => parts.includes(part))
  return 1 + Math.max(0, ...earlier.filter(shares).map(({ attemptNumber }) => attemptNumber))
}
