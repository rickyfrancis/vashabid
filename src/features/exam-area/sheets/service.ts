import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { siteDay } from '../days'
import { PayloadExamProfiles } from '../profile-repository'
import type { AnswerKey } from './check'
import { cleanMarkChanges, isId, parseStart } from './input'
import { isSheetLook } from './looks'
import { PayloadSheets, type StoredSheet } from './repository'
import { marksOf } from './stored'
import { questionsOf, type SheetPart } from './table'
import type { SavedMarks, SheetStartPage, SheetTest, SheetView, StartResult } from './types'

export const sheetNumber = (id: number) => String(id).padStart(7, '0')

/** The key's entries of the questions of a sheet. */
const keyOf = (key: AnswerKey, parts: readonly SheetPart[]): AnswerKey =>
  Object.fromEntries(questionsOf(parts).flatMap(({ number }) => (key[number] ? [[number, key[number]]] : [])))

const testOf = ({ address, id, name, prepared, source, videoId }: SheetTest): SheetTest => ({ address, id, name, prepared, source, videoId })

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

  /** What the start page shows. */
  async startPage(): Promise<SheetStartPage> {
    const { birthDate, centre, firstName, surname, town } = await this.profiles.findSheetSettings()
    return { details: { birthDate, centre, firstName, surname, town }, open: [], tests: [] }
  }

  /** A sheet of the learner; null when there is none. */
  async view(id: unknown, _now: Date): Promise<null | SheetView> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    return stored && this.viewOf(stored)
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

  /** Hands a sheet in with the last marks; null when there is none. */
  async handIn(id: unknown, changes: unknown, now: Date): Promise<'checking' | 'finished' | null> {
    const stored = isId(id) ? await this.sheets.find(id) : null
    return stored && this.sheets.handIn(stored.id, cleanMarkChanges(changes, stored.sheet.parts), now)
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

  private viewOf(stored: StoredSheet): SheetView {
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
    return { ...base, key: keyOf(test.key, sheet.parts), said: { answeredAt: sheet.saidAt, answers: sheet.said }, state: 'checking' }
  }
}

export const sheetServiceFor = (learner: ActingLearner, payload?: () => Promise<Payload>): SheetService =>
  new SheetService(new PayloadSheets(learner, payload), new PayloadExamProfiles(learner, payload))
