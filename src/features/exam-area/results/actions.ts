'use server'

import { revalidatePath } from 'next/cache'

import { requireExam } from '@/features/account-features/require-feature.server'
import { levelAreas } from '@/features/exam/parts'
import { PayloadExamAttempts } from '../attempts-repository'
import { siteDay } from '../days'
import { parsePaper, type PaperErrors } from './paper'
import type { PaperFormValues } from './paper-form-values'
import { examAppPath } from '@/features/exams/paths'

export type PaperFormState =
  | { errors: PaperErrors; status: 'invalid'; values: PaperFormValues }
  | { status: 'gone' | 'idle' | 'saved' }

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const showAgain = () => revalidatePath(examAppPath('dtz-b1', 'results'), 'page')

/** Keeps the points of a practice exam: a new one without an id, or a correction of one of the learner's. */
export async function savePaper(id: null | number, _previous: PaperFormState, form: FormData): Promise<PaperFormState> {
  const { user } = await requireExam('dtz-b1')
  const parsed = parsePaper(form, siteDay(new Date()))
  if ('errors' in parsed) {
    const values = Object.fromEntries(['day', 'name', ...levelAreas].map((name) => [name, String(form.get(name) ?? '')])) as unknown as PaperFormValues
    return { errors: parsed.errors, status: 'invalid', values }
  }
  if (id !== null && !isId(id)) return { status: 'gone' }
  const kept = await new PayloadExamAttempts(user).savePaper(id, parsed.paper)
  showAgain()
  return { status: kept ? 'saved' : 'gone' }
}

/** False when the learner has no such practice exam (any more). */
export async function deletePaper(id: number): Promise<boolean> {
  const { user } = await requireExam('dtz-b1')
  const deleted = isId(id) && (await new PayloadExamAttempts(user).deletePaper(id))
  showAgain()
  return deleted
}
