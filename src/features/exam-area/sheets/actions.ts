'use server'

import { revalidatePath } from 'next/cache'

import { requireExam } from '@/features/account-features/require-feature.server'
import { getPathname, redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { examAppPath, examPath } from '@/features/exams/paths'
import { kindOf } from '@/lib/error-kind'
import { oncePerProcess, SlidingWindowRateLimiter } from '@/lib/rate-limit'
import { sheetServiceFor, type SheetService } from './service'
import { isVideoId } from './source'
import { nearestTown } from './towns/towns'
import type { ClocksLeft, StartResult, ThrownLetter } from './types'
import { videoTitle } from './video/title'

/** Far more videos than a learner enters in an hour; it limits what a script can make this site ask of YouTube. */
const titlesAsked = oncePerProcess('sheet-titles-per-hour', () => new SlidingWindowRateLimiter({ limit: 60, windowMs: 60 * 60 * 1000 }))

/** The answer sheet's actions that no tap on a box waits for. Each checks the learner anew; the service checks the rest. */

type StartFailure = Extract<StartResult, { kind: 'gone' | 'invalid' }> | { kind: 'failed' }
/** What the start page is answered with, where it is not sent on to the sheet: a video's sheet it loads itself. */
export type StartReply = StartFailure | { href: string; kind: 'video' }

async function withService<T>(what: string, failed: T, work: (service: SheetService) => Promise<T>): Promise<T> {
  const { user } = await requireExam('dtz-b1')
  try {
    return await work(sheetServiceFor(user))
  } catch (error) {
    console.error(`${what} (${kindOf(error)}).`)
    return failed
  }
}

/** Far more than one learner's taps; it limits what a script can make this server work. */
const townsAsked = oncePerProcess('sheet-towns-per-hour', () => new SlidingWindowRateLimiter({ limit: 30, windowMs: 60 * 60 * 1000 }))

/**
 * Begins a sheet, or goes on with the open one, and shows it. The sheet of a video is loaded as a page of its own, which
 * may load the player (#257): for that one the address is given back.
 */
export async function startSheet(input: unknown, locale: string): Promise<StartReply> {
  const started = await withService<StartFailure | (StartResult & { video?: boolean })>('An answer sheet could not begin', { kind: 'failed' }, async (service) => {
    const result = await service.start(input, new Date())
    return 'sheet' in result ? { ...result, video: (await service.view(result.sheet))?.test.videoId != null } : result
  })
  if (!('sheet' in started)) return started
  const to = { href: examPath('dtz-b1', 'practise', 'sheets', started.sheet), locale: isLocale(locale) ? locale : defaultLocale }
  return started.video ? { href: getPathname(to), kind: 'video' } : redirect(to)
}

export async function signSheet(id: number): Promise<boolean> {
  return withService('An answer sheet could not be signed', false, (service) => service.sign(id, new Date()))
}

export async function setSheetLook(id: number, look: string): Promise<boolean> {
  return withService('The look of an answer sheet could not be kept', false, (service) => service.setLook(id, look))
}

/** Begins the clock of Lesen or Schreiben (#260); what is left of each, or null. */
export async function beginSheetClock(id: number, part: string): Promise<ClocksLeft | null> {
  return withService('A clock of an answer sheet could not begin', null, (service) => service.beginClock(id, part, new Date()))
}

/** Crosses the box A or B of Schreiben (#260). */
export async function chooseSheetTask(id: number, choice: string): Promise<boolean> {
  return withService('A letter task of an answer sheet could not be chosen', false, (service) => service.chooseTask(id, choice, new Date()))
}

/** What a finished sheet counts for has changed: Results and Today show it at once (#259). */
function countsAnew(changed: boolean): boolean {
  if (changed) {
    revalidatePath(examAppPath('dtz-b1', 'results'), 'page')
    revalidatePath(examAppPath('dtz-b1', '(overview)'), 'page')
  }
  return changed
}

export async function correctSheet(id: number, said: unknown): Promise<boolean> {
  return countsAnew(await withService('A check could not be corrected', false, (service) => service.correct(id, said)))
}

/** Why a wrong answer of a finished sheet was wrong (#259); null takes it back. */
export async function setSheetReason(id: number, number: number, reason: null | string): Promise<boolean> {
  return withService('A reason could not be kept', false, (service) => service.setReason(id, number, reason))
}

/** Leaves a finished sheet out of what counts (#259), or takes it back. */
export async function setSheetLeftOut(id: number, leftOut: boolean): Promise<boolean> {
  return countsAnew(await withService('A sheet could not be left out', false, (service) => service.setLeftOut(id, leftOut)))
}

export async function discardSheet(id: number): Promise<boolean | ThrownLetter> {
  return withService<boolean | ThrownLetter>('An answer sheet could not be thrown away', false, (service) => service.discard(id))
}

/** The title of a YouTube video, to suggest as the test's name (#257); null where there is none to suggest. */
export async function videoTitleOf(videoId: string): Promise<null | string> {
  const { user } = await requireExam('dtz-b1')
  if (!isVideoId(videoId) || !titlesAsked.consume(String(user.id)).allowed) return null
  return videoTitle(videoId)
}

/**
 * The town at a position, for the head of the sheet (#257); null where none is near. Matched here against a list of
 * towns: nothing is asked of anyone else, and the position is neither stored nor logged.
 */
export async function townAt(latitude: number, longitude: number): Promise<null | string> {
  const { user } = await requireExam('dtz-b1')
  return townsAsked.consume(String(user.id)).allowed ? nearestTown(latitude, longitude) : null
}
