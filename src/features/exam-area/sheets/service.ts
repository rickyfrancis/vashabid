import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { siteDay } from '../days'
import { PayloadExamProfiles } from '../profile-repository'
import { attemptNumberFor, correctCheck, endCheck, resultsOf, scoreOf, type AnswerKey } from './check'
import { firstTries } from './first-tries'
import { cleanMarkChanges, cleanSaid, cleanSaidChanges, isId, parseStart } from './input'
import { isSheetLook } from './looks'
import { teileOverTime } from './over-time'
import { countReasons, isReasonFor } from './reasons'
import { PayloadSheets, type StoredSheet } from './repository'
import { marksOf, statementsOf } from './stored'
import { questionsOf, type SheetPart } from './table'
import type { ListedTest, OpenSheet, SavedMarks, SavedSaid, SheetResults, SheetStartPage, SheetTest, SheetView, StartResult } from './types'

export const sheetNumber = (id: number) => String(id).padStart(7, '0')

/** The key's entries of the questions of a sheet. */
const keyOf = (key: AnswerKey, parts: readonly SheetPart[]): AnswerKey =>
  Object.fromEntries(questionsOf(parts).flatMap(({ number }) => (key[number] ? [[number, key[number]]] : [])))

const testOf = ({ address, id, name, prepared, source, unlisted, videoId }: SheetTest): SheetTest => ({ address, id, name, prepared, source, ...(unlisted ? { unlisted } : {}), videoId })

const openOf = (sheets: readonly StoredSheet[]): OpenSheet[] =>
  sheets
    .filter(({ finishedAt }) => !finishedAt)
    .reverse()
    .map(({ id, sheet, test }) => ({ handedIn: sheet.handedInAt !== null, id, parts: sheet.parts, test: testOf(test) }))

/** Which Teile of each of these finished sheets were first tries (#259). */
const firstTriesOf = (finished: readonly StoredSheet[]) => firstTries(finished.map(({ finishedAt, id, sheet, test }) => ({ finishedAt: finishedAt!, id, parts: sheet.parts, test: test.id })))

/**
 * The answer sheet for tests from outside the site (#256). Everything the browser sends is checked here, and nothing of
 * a test's key leaves before the sheet is handed in: a page before that only learns whether there is one.
 */
export class SheetService {
  constructor(
    private readonly sheets: PayloadSheets,
    private readonly profiles: PayloadExamProfiles,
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
    const finished = (await this.sheets.findAll()).filter((sheet) => sheet.finishedAt)
    const triedFirst = firstTriesOf(finished)
    const counted = finished.map(({ day, id, results, sheet }) => ({ day, firstParts: triedFirst.get(id)!, id, leftOut: sheet.leftOut === true, results: results ?? {} }))
    const sheets = finished
      .map(({ day, id, results, sheet, test }) => {
        const { right, total } = scoreOf(sheet.parts, results ?? {})
        return { day, firstParts: triedFirst.get(id)!, id, leftOut: sheet.leftOut === true, parts: sheet.parts, right, test: testOf(test), total }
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
      tests.set(test.id, { last: { day, parts: sheet.parts, right, sheet: id, total }, test: testOf(test) })
    }
    const prepared = offered
      .map((test) => ({ parts: test.parts, test: testOf(test) }))
      .sort((one, other) => one.test.name.localeCompare(other.test.name, 'de', { numeric: true }))
    return { details: { birthDate, centre, firstName, surname, town }, open: openOf(sheets), prepared, tests: [...tests.values()] }
  }

  /** Throws away a sheet that is not finished. */
  async discard(id: unknown): Promise<boolean> {
    return isId(id) && this.sheets.discard(id)
  }

  /** A sheet of the learner; null when there is none. */
  async view(id: unknown): Promise<null | SheetView> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return null
    // The reasons of the other sheets are only for a finished one's score.
    return this.viewOf(stored, stored.finishedAt ? await this.sheets.findAll() : [])
  }

  /** Keeps marks as they are made. With none it tells what is kept. */
  async save(id: unknown, changes: unknown, now: Date): Promise<SavedMarks> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return { kind: 'gone' }
    const saved = await this.sheets.save(stored.id, cleanMarkChanges(changes, stored.sheet.parts))
    if (saved === null) return { kind: 'gone' }
    if (saved === 'closed') return { kind: 'finished' }
    return { answeredAt: saved.answeredAt, answers: saved.answers, kind: 'open', msLeft: null, now: now.getTime() }
  }

  /**
   * Hands a sheet in with the last marks; null when there is none. Where the key knows the right letter of every
   * question there is nothing to check, and the sheet is scored at once.
   */
  async handIn(id: unknown, changes: unknown, now: Date): Promise<'checking' | 'finished' | null> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    if (!stored) return null
    const state = await this.sheets.handIn(stored.id, cleanMarkChanges(changes, stored.sheet.parts), now)
    const known = questionsOf(stored.sheet.parts).every(({ number }) => 'right' in (stored.test.key[number] ?? {}))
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
      const earlier = others.map((each) => ({ attemptNumber: each.attemptNumber, parts: each.sheet.parts }))
      return { attemptNumber: attemptNumberFor(parts, earlier), finishedAt: now, key: sheet.test.prepared ? sheet.test.key : checked.key, said: checked.said }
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

  private viewOf(stored: StoredSheet, all: readonly StoredSheet[]): SheetView {
    const { sheet, test } = stored
    const base = {
      header: { ...sheet.header, day: stored.day },
      id: stored.id,
      look: sheet.look,
      marks: marksOf(stored),
      number: sheetNumber(stored.id),
      parts: sheet.parts,
      signedAt: sheet.signedAt,
      test: testOf(test),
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
    const firstParts = firstTriesOf(finished).get(stored.id)!
    const reasons = sheet.reasons ?? {}
    return { ...base, ...corrected, allReasons, attemptNumber: stored.attemptNumber, firstParts, key, leftOut: sheet.leftOut === true, reasons, results, said: statementsOf(sheet.said), score, state: 'finished' }
  }
}

export const sheetServiceFor = (learner: ActingLearner, payload?: () => Promise<Payload>): SheetService =>
  new SheetService(new PayloadSheets(learner, payload), new PayloadExamProfiles(learner, payload))
