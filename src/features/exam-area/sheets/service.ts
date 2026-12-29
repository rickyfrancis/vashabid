import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { siteDay } from '../days'
import { PayloadExamProfiles } from '../profile-repository'
import { isId, parseStart } from './input'
import type { Mark } from './pen'
import { PayloadSheets, type StoredSheet } from './repository'
import type { SheetStartPage, SheetTest, SheetView, StartResult } from './types'
import type { KeptAnswers } from '../item-tasks/rules'

export const sheetNumber = (id: number) => String(id).padStart(7, '0')

/** The crossed and filled boxes and the flags, number by number. */
function marksOf({ answeredAt, answers, sheet }: StoredSheet): KeptAnswers<Mark> {
  return {
    answeredAt,
    answers: Object.fromEntries(Object.keys(answeredAt).map((number) => [number, { answer: answers[number] ?? null, filled: sheet.filled[number] ?? [], unsure: sheet.unsure.includes(Number(number)) }])),
  }
}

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

  private viewOf(stored: StoredSheet): SheetView {
    const { sheet, test } = stored
    return {
      hasKey: Object.keys(test.key).length > 0,
      header: { ...sheet.header, day: stored.day },
      id: stored.id,
      look: sheet.look,
      marks: marksOf(stored),
      number: sheetNumber(stored.id),
      parts: sheet.parts,
      signedAt: sheet.signedAt,
      state: 'answering',
      test: testOf(test),
    }
  }
}

export const sheetServiceFor = (learner: ActingLearner, payload?: () => Promise<Payload>): SheetService =>
  new SheetService(new PayloadSheets(learner, payload), new PayloadExamProfiles(learner, payload))
