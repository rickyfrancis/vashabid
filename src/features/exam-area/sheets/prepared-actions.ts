'use server'

import { kindOf } from '@/lib/error-kind'
import { preparedTests, type PreparedSave } from './prepared'
import { requirePreparer } from './preparer.server'

/** What an admin does to prepared tests (#261). Each asks anew who is asking. */

async function asPreparer<T>(failed: T, work: () => Promise<T>): Promise<T> {
  await requirePreparer()
  try {
    return await work()
  } catch (error) {
    console.error(`A prepared test could not be saved (${kindOf(error)}).`)
    return failed
  }
}

export async function savePreparedTest(id: null | number, input: unknown): Promise<PreparedSave | { kind: 'failed' }> {
  return asPreparer<PreparedSave | { kind: 'failed' }>({ kind: 'failed' }, () => preparedTests().save(id, input))
}

export async function listPreparedTest(id: number, listed: boolean): Promise<boolean> {
  return asPreparer(false, () => preparedTests().setListed(id, listed === true))
}
