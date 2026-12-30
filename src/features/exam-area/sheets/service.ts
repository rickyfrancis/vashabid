import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { siteDay } from '../days'
import { mockClock } from '../mock/clock.server'
import { PayloadExamProfiles } from '../profile-repository'
import { isTooShort } from '../writing/letter'
import type { SheetLetter } from '../writing/letter-points'
import { writingServiceFor, type Writer, type WritingService } from '../writing/service'
import type { SaveResult } from '../writing/types'
import { attemptNumberFor, correctCheck, endCheck, resultsOf, scoreOf, type AnswerKey } from './check'
import { clockedParts, clockedPartsOf, clockMsLeft, isLocked, splitByClock } from './clock'
import { firstTries, teileOf, triedOn } from './first-tries'
import { cleanMarkChanges, cleanSaid, cleanSaidChanges, isId, parseStart } from './input'
import { letterChoices } from './letter-task'
import { isSheetLook } from './looks'
import type { Mark } from './pen'
import { teileOverTime } from './over-time'
import { countReasons, isReasonFor } from './reasons'
import { PayloadSheets, type StoredSheet } from './repository'
import { marksOf, statementsOf } from './stored'
import { questionsOf, type SheetPart } from './table'
import type { ClocksLeft, ListedTest, OpenSheet, SavedMarks, SavedSaid, SheetData, SheetLetterView, SheetResults, SheetStartPage, SheetTest, SheetView, SheetWriting, StartResult, ThrownLetter } from './types'

export const sheetNumber = (id: number) => String(id).padStart(7, '0')

/** The key's entries of the questions of a sheet. */
const keyOf = (key: AnswerKey, parts: readonly SheetPart[]): AnswerKey =>
  Object.fromEntries(questionsOf(parts).flatMap(({ number }) => (key[number] ? [[number, key[number]]] : [])))

const testOf = ({ address, id, name, prepared, source, unlisted, videoId }: SheetTest): SheetTest => ({ address, id, name, prepared, source, ...(unlisted ? { unlisted } : {}), videoId })

/** `letter` on what has Schreiben, and nothing on what has not. */
const hasLetter = ({ letter }: SheetData): { letter?: true } => (letter ? { letter: true } : {})

const openOf = (sheets: readonly StoredSheet[]): OpenSheet[] =>
  sheets
    .filter(({ finishedAt }) => !finishedAt)
    .reverse()
    .map(({ id, sheet, test }) => ({ handedIn: sheet.handedInAt !== null, id, ...hasLetter(sheet), parts: sheet.parts, test: testOf(test) }))

/** What is left of each part of the sheet that has a clock; nothing for a sheet without clocks. */
function clocksLeft({ clocks, letter, parts }: SheetData, now: Date): { clocks?: ClocksLeft } {
  if (!clocks) return {}
  return { clocks: Object.fromEntries(clockedPartsOf(parts, Boolean(letter)).map((part) => [part, clockMsLeft(clocks, part, now)])) }
}

/** Which Teile of each of these finished sheets were first tries (#259). */
const firstTriesOf = (finished: readonly StoredSheet[], letters: ReadonlyMap<number, SheetLetter>) =>
  firstTries(finished.map(({ finishedAt, id, sheet, source }) => ({ finishedAt: finishedAt!, id, parts: triedOn(sheet.parts, letters.get(id)?.written === true), source })))

/**
 * The answer sheet for tests from outside the site (#256). Everything the browser sends is checked here, and nothing of
 * a test's key leaves before the sheet is handed in: a page before that only learns whether there is one.
 */
export class SheetService {
  constructor(
    private readonly sheets: PayloadSheets,
    private readonly profiles: PayloadExamProfiles,
    private readonly writing: WritingService,
  ) {}

  /** Begins a sheet of a test, or goes on with the open one of the same test and parts. */
  async start(input: unknown, now: Date): Promise<StartResult> {
    const day = siteDay(now)
    const parsed = parseStart(input, day)
    if ('errors' in parsed) return { errors: parsed.errors, kind: 'invalid' }
    const { look } = await this.profiles.findSheetSettings()
    const begun = await this.sheets.begin(parsed.start, { day, look, now })
    if (!begun) return { kind: 'gone' }
    await this.profiles.saveSheetDetails(parsed.start.header)
    return begun
  }

  /** The sheets that are not finished, the newest first. */
  async openSheets(): Promise<OpenSheet[]> {
    return openOf(await this.sheets.findAll())
  }

  /** The finished sheets for the Results page (#259), and how the Teile went over time. */
  async results(): Promise<SheetResults> {
    const [all, letters] = await Promise.all([this.sheets.findAll(), this.sheets.findLetters()])
    const finished = all.filter((sheet) => sheet.finishedAt)
    const triedFirst = firstTriesOf(finished, letters)
    const counted = finished.map(({ day, id, results, sheet }) => ({ day, firstParts: teileOf(triedFirst.get(id)!), id, leftOut: sheet.leftOut === true, results: results ?? {} }))
    const sheets = finished
      .map(({ day, id, results, sheet, test }) => {
        const { right, total } = scoreOf(sheet.parts, results ?? {})
        const tried = triedFirst.get(id)!
        const letter = letters.get(id)
        const schreiben = letter?.written ? { first: tried.includes('schreiben'), points: letter.points } : null
        return { day, firstParts: teileOf(tried), id, leftOut: sheet.leftOut === true, letter: Boolean(sheet.letter), parts: sheet.parts, right, schreiben, test: testOf(test), total }
      })
      .sort((one, other) => other.day.localeCompare(one.day) || other.id - one.id)
    return { sheets, teile: teileOverTime(counted) }
  }

  /** What the start page shows. */
  async startPage(): Promise<SheetStartPage> {
    const [{ birthDate, centre, firstName, surname, town }, sheets, offered] = await Promise.all([this.profiles.findSheetSettings(), this.sheets.findAll(), this.sheets.findPrepared()])
    // By test, the one finished last first.
    const tests = new Map<number, ListedTest>()
    const finished = sheets.filter((sheet) => sheet.finishedAt).sort((one, other) => other.finishedAt!.getTime() - one.finishedAt!.getTime() || other.id - one.id)
    for (const { day, id, results, sheet, test } of finished) {
      if (tests.has(test.id)) continue
      const { right, total } = scoreOf(sheet.parts, results ?? {})
      // A prepared test keeps nobody's tasks: a repeat has those of the learner's own last sheet.
      const pasted = test.letterTasks ?? sheet.letter?.tasks
      const tasks = pasted ? { letterTasks: pasted } : {}
      tests.set(test.id, { last: { day, ...hasLetter(sheet), parts: sheet.parts, right, sheet: id, total }, ...tasks, test: testOf(test) })
    }
    const prepared = offered
      .map((test) => ({ parts: test.parts, test: testOf(test) }))
      .sort((one, other) => one.test.name.localeCompare(other.test.name, 'de', { numeric: true }))
    return { details: { birthDate, centre, firstName, surname, town }, open: openOf(sheets), prepared, tests: [...tests.values()] }
  }

  /** Throws away a sheet that is not finished. */
  async discard(id: unknown): Promise<boolean | ThrownLetter> {
    return isId(id) && this.sheets.discard(id)
  }

  /** A sheet of the learner; null when there is none. */
  async view(id: unknown, now = new Date()): Promise<null | SheetView> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return null
    // The reasons of the other sheets are only for a finished one's score.
    const [all, letters] = stored.finishedAt ? await Promise.all([this.sheets.findAll(), this.sheets.findLetters()]) : [[], new Map<number, SheetLetter>()]
    return this.viewOf(stored, now, all, letters)
  }

  /** Keeps marks as they are made. With none it tells what is kept. */
  async save(id: unknown, changes: unknown, now: Date): Promise<SavedMarks> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return { kind: 'gone' }
    const { refused, taken } = splitByClock<Mark>(cleanMarkChanges(changes, stored.sheet.parts), stored.sheet.clocks, now)
    const saved = await this.sheets.save(stored.id, taken)
    if (saved === null) return { kind: 'gone' }
    if (saved === 'closed') return { kind: 'finished' }
    const sent = cleanMarkChanges(changes, stored.sheet.parts)
    const answers = { ...saved.answers }
    const answeredAt = { ...saved.answeredAt }
    // What stands, a little newer than what was refused, so that the page takes it over and sends it no more.
    for (const number of refused) {
      answers[number] ??= { answer: null, filled: [], unsure: false }
      answeredAt[number] = Math.max(answeredAt[number] ?? 0, sent[number].at + 1)
    }
    return { answeredAt, answers, ...clocksLeft(stored.sheet, now), kind: 'open', msLeft: null, now: now.getTime() }
  }

  /** Begins the clock of Lesen or Schreiben (#260); what is left of each, or null when there is nothing to begin. */
  async beginClock(id: unknown, part: unknown, now: Date): Promise<ClocksLeft | null> {
    const known = clockedParts.find((each) => each === part)
    const stored = known && isId(id) ? await this.sheets.find(id) : null
    if (!known || !stored) return null
    const clocks = await this.sheets.beginClock(stored.id, known, now, mockClock().factor)
    return (clocks && clocksLeft({ ...stored.sheet, clocks }, now).clocks) ?? null
  }

  /** Crosses the box A or B of Schreiben (#260). */
  async chooseTask(id: unknown, choice: unknown, now: Date): Promise<boolean> {
    const known = letterChoices.find((each) => each === choice)
    return known !== undefined && isId(id) && this.sheets.chooseTask(id, known, now)
  }

  /** Keeps the letter of a sheet (#260) as it is typed: `closed` after the hand-in and once the time of Schreiben is over. */
  async saveLetter(id: unknown, sent: unknown, now: Date): Promise<SaveResult> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored?.sheet.letter || stored.sheet.handedInAt || stored.finishedAt || isLocked(stored.sheet.clocks, 'schreiben', now)) return { kind: 'closed' }
    return this.writing.save(sent, { sheet: stored.id })
  }

  /**
   * The letter of a sheet as the page that keeps it reads it (#260). One whose time is over is no draft any more, though
   * it is handed in only with the sheet. Null when there is none.
   */
  async letterView(id: unknown, now: Date): Promise<null | SheetLetterView> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    const view = stored?.sheet.letter ? await this.writing.openOfSheet(stored.id) : null
    if (!stored?.sheet.letter || !view) return null
    const { chosen } = stored.sheet.letter
    const isOver = stored.sheet.handedInAt !== null || isLocked(stored.sheet.clocks, 'schreiben', now)
    return isOver && view.first?.state === 'draft' ? { ...view, chosen, first: { ...view.first, state: 'waiting' } } : { ...view, chosen }
  }

  /**
   * Hands a sheet in with the last marks; null when there is none. The letter is handed in with it, and waits for its
   * grade as every letter does. `choose`: a letter was written for one of two tasks, and no box says for which (#260).
   * Where the key knows the right letter of every question there is nothing to check, and the sheet is scored at once.
   */
  async handIn(id: unknown, changes: unknown, now: Date): Promise<'checking' | 'choose' | 'finished' | null> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return null
    const { letter, parts } = stored.sheet
    const { taken } = splitByClock<Mark>(cleanMarkChanges(changes, parts), stored.sheet.clocks, now)
    if (letter && !stored.sheet.handedInAt && !stored.finishedAt) {
      const written = (await this.writing.openOfSheet(stored.id))?.first
      // The letter first: should the sheet's own hand-in fail, the learner hands in again. The box is asked for on the
      // very text that is handed in, which another device may have written on since it was read here.
      const hasBox = letter.tasks.length === 1 || letter.chosen !== null
      const handed = written ? await this.writing.handInStored(written.id, (text) => hasBox || isTooShort(text)) : true
      if (handed !== true) {
        // What was crossed is kept all the same.
        await this.sheets.save(stored.id, taken)
        if (handed === 'refused') return 'choose'
        throw new Error('The letter of an answer sheet changed during every try to hand it in')
      }
    }
    const state = await this.sheets.handIn(stored.id, taken, now)
    const known = questionsOf(parts).every(({ number }) => 'right' in (stored.test.key[number] ?? {}))
    if (state !== 'checking' || !known) return state
    // No page has asked about anything.
    return this.finish(stored.id, {}, [], now)
  }

  /** Keeps the statements of the check as they are made. With none it tells what is kept. */
  async say(id: unknown, changes: unknown, now: Date): Promise<SavedSaid> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return { kind: 'gone' }
    const saved = await this.sheets.say(stored.id, cleanSaidChanges(changes, stored.sheet.parts))
    if (saved === null) return { kind: 'gone' }
    if (saved === 'closed') return { kind: 'finished' }
    return { ...saved, kind: 'open', msLeft: null, now: now.getTime() }
  }

  /**
   * Ends the check with the last statements: the key learns from it, and the sheet is scored. `asked`: the numbers the
   * page left to the learner. Where the key has changed so that another is open now, nothing is settled and the check
   * goes on. What was said is kept either way. Null when there is no sheet of the learner's that was handed in.
   */
  async finish(id: unknown, changes: unknown, asked: unknown, now: Date): Promise<'checking' | 'finished' | null> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored?.sheet.handedInAt) return null
    if (stored.finishedAt) return 'finished'
    await this.sheets.say(stored.id, cleanSaidChanges(changes, stored.sheet.parts))
    const numbers = Array.isArray(asked) ? asked.filter((number): number is number => Number.isInteger(number)) : []
    const settled = await this.sheets.settle(stored.id, (sheet, others) => {
      if (sheet.finishedAt || !sheet.sheet.handedInAt) return null
      const { parts } = sheet.sheet
      const checked = endCheck(parts, sheet.answers, sheet.test.key, statementsOf(sheet.sheet.said), numbers)
      if (!checked) return null
      const earlier = others.map((each) => ({ attemptNumber: each.attemptNumber, letter: Boolean(each.sheet.letter), parts: each.sheet.parts }))
      return { attemptNumber: attemptNumberFor(parts, earlier, Boolean(sheet.sheet.letter)), finishedAt: now, key: sheet.test.prepared ? sheet.test.key : checked.key, said: checked.said }
    })
    if (settled) return 'finished'
    // The page showed an older key, or another window has ended the check meanwhile.
    const found = await this.sheets.find(stored.id)
    return found ? (found.finishedAt ? 'finished' : 'checking') : null
  }

  /** Other statements about a finished check: the key, and every finished sheet of the test, follow. */
  async correct(id: unknown, sent: unknown): Promise<boolean> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored?.finishedAt) return false
    return this.sheets.settle(stored.id, (sheet) => {
      if (!sheet.finishedAt) return null
      const { parts } = sheet.sheet
      const corrected = correctCheck(parts, sheet.answers, sheet.test.key, statementsOf(sheet.sheet.said), cleanSaid(sent, parts))
      return { attemptNumber: sheet.attemptNumber, finishedAt: sheet.finishedAt, key: sheet.test.prepared ? sheet.test.key : corrected.key, said: corrected.said }
    })
  }

  /** Says why a wrong answer of a finished sheet was wrong (#259); null takes it back. */
  async setReason(id: unknown, number: unknown, reason: unknown): Promise<boolean> {
    if (!isId(id) || !isId(number) || (reason !== null && !isReasonFor(number, reason))) return false
    return this.sheets.setReason(id, number, reason)
  }

  /** Leaves a finished sheet out of everything that counts (#259), or takes it back. Its try stays what it was. */
  async setLeftOut(id: unknown, leftOut: unknown): Promise<boolean> {
    return isId(id) && typeof leftOut === 'boolean' && this.sheets.setLeftOut(id, leftOut)
  }

  async sign(id: unknown, now: Date): Promise<boolean> {
    return isId(id) ? this.sheets.sign(id, now) : false
  }

  /** The look of a sheet, remembered for the next. */
  async setLook(id: unknown, look: unknown): Promise<boolean> {
    if (!isId(id) || !isSheetLook(look) || !(await this.sheets.setLook(id, look))) return false
    await this.profiles.saveSheetLook(look)
    return true
  }

  /** Schreiben of a sheet, as its page shows it. */
  private async writingOf({ id, sheet }: StoredSheet): Promise<{ writing?: SheetWriting }> {
    if (!sheet.letter) return {}
    const [view, offer] = await Promise.all([this.writing.openOfSheet(id), sheet.handedInAt ? this.writing.offer() : ({ kind: 'unavailable' } as const)])
    if (!view?.first) return {}
    const { chosen, tasks } = sheet.letter
    return { writing: { account: this.sheets.learnerId, chosen, letter: view.first, offer, tasks, topics: view.topics } }
  }

  private async viewOf(stored: StoredSheet, now: Date, all: readonly StoredSheet[], letters: ReadonlyMap<number, SheetLetter>): Promise<SheetView> {
    const { sheet, test } = stored
    const base = {
      ...clocksLeft(sheet, now),
      header: { ...sheet.header, day: stored.day },
      id: stored.id,
      look: sheet.look,
      marks: marksOf(stored),
      number: sheetNumber(stored.id),
      parts: sheet.parts,
      signedAt: sheet.signedAt,
      test: testOf(test),
      ...(await this.writingOf(stored)),
    }
    // Nothing of the key before the hand-in, only whether this sheet has something that scores itself.
    if (!sheet.handedInAt) return { ...base, hasKey: questionsOf(sheet.parts).some(({ number }) => number in test.key), state: 'answering' }
    const key = keyOf(test.key, sheet.parts)
    if (!stored.finishedAt) return { ...base, key, said: { answeredAt: sheet.saidAt, answers: sheet.said }, state: 'checking' }
    const results = stored.results ?? resultsOf(sheet.parts, stored.answers, test.key, statementsOf(sheet.said))
    const corrected = typeof sheet.keyCorrectedAt === 'string' ? { keyCorrectedAt: sheet.keyCorrectedAt } : {}
    const score = scoreOf(sheet.parts, results)
    const finished = all.filter((each) => each.finishedAt)
    const allReasons = countReasons(finished.filter((each) => !each.sheet.leftOut).map((each) => each.sheet.reasons ?? {}))
    const tried = firstTriesOf(finished, letters).get(stored.id)!
    const schreibenFirst = letters.get(stored.id)?.written ? tried.includes('schreiben') : null
    const reasons = sheet.reasons ?? {}
    return { ...base, ...corrected, allReasons, attemptNumber: stored.attemptNumber, firstParts: teileOf(tried), key, leftOut: sheet.leftOut === true, reasons, results, said: statementsOf(sheet.said), schreibenFirst, score, state: 'finished' }
  }
}

/** `learner`: the letter of a sheet is graded only for who may use the AI (#260). */
export const sheetServiceFor = (
  // Without a status and features, as where only the id is at hand, nothing is sent to the AI.
  learner: ActingLearner & Partial<Pick<Writer, 'accountStatus' | 'features'>>,
  payload?: () => Promise<Payload>,
  writing: Parameters<typeof writingServiceFor>[1] = {},
): SheetService => new SheetService(new PayloadSheets(learner, payload), new PayloadExamProfiles(learner, payload), writingServiceFor(learner as Writer, { ...writing, payload }))
