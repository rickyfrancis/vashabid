'use server'

import { requireExam } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'
import { kindOf } from '@/lib/error-kind'
import { sheetServiceFor, type SheetService } from './service'
import type { StartResult } from './types'

/** The answer sheet's actions that no tap on a box waits for. Each checks the learner anew; the service checks the rest. */

export type StartFailure = Extract<StartResult, { kind: 'gone' | 'invalid' }> | { kind: 'failed' }

async function withService<T>(what: string, failed: T, work: (service: SheetService) => Promise<T>): Promise<T> {
  const { user } = await requireExam('dtz-b1')
  try {
    return await work(sheetServiceFor(user))
  } catch (error) {
    console.error(`${what} (${kindOf(error)}).`)
    return failed
  }
}

/** Begins a sheet, or goes on with the open one, and shows it. */
export async function startSheet(input: unknown, locale: string): Promise<StartFailure> {
  const started = await withService<StartFailure | StartResult>('An answer sheet could not begin', { kind: 'failed' }, (service) => service.start(input, new Date()))
  if (started.kind !== 'begun' && started.kind !== 'open') return started
  return redirect({ href: examPath('dtz-b1', 'practise', 'sheets', started.sheet), locale: isLocale(locale) ? locale : defaultLocale })
}

export async function signSheet(id: number): Promise<boolean> {
  return withService('An answer sheet could not be signed', false, (service) => service.sign(id, new Date()))
}

export async function setSheetLook(id: number, look: string): Promise<boolean> {
  return withService('The look of an answer sheet could not be kept', false, (service) => service.setLook(id, look))
}

export async function correctSheet(id: number, said: unknown): Promise<boolean> {
  return withService('A check could not be corrected', false, (service) => service.correct(id, said, new Date()))
}

export async function discardSheet(id: number): Promise<boolean> {
  return withService('An answer sheet could not be thrown away', false, (service) => service.discard(id))
}
