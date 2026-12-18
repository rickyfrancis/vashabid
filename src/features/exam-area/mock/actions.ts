'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { sprechenCriteria } from '@/features/exam/scoring'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { kindOf } from '@/lib/error-kind'
import { latinDigits } from '../latin-digits'
import { mockServiceFor } from './service'

/** Begins a mock exam of a form, or goes on with the one that is open. */
export async function beginMock(form: number, locale: string): Promise<{ kind: 'failed' | 'unavailable' }> {
  const { user } = await requireFeature('exam')
  let begun: Awaited<ReturnType<ReturnType<typeof mockServiceFor>['begin']>>
  try {
    begun = await mockServiceFor(user).begin(form, new Date())
  } catch (error) {
    console.error(`A mock exam could not begin (${kindOf(error)}).`)
    return { kind: 'failed' }
  }
  if (begun.kind === 'unavailable') return { kind: 'unavailable' }
  return redirect({ href: `/exam/mock/${begun.mock}`, locale: isLocale(locale) ? locale : defaultLocale })
}

export type PointsFormState = { status: 'idle' | 'invalid' | 'saved' }

/** Points a person gave Schreiben or Sprechen of a closed mock; empty takes them back. A comma counts as a point. */
export async function typeMockPoints(mock: number, area: 'schreiben' | 'sprechen', _previous: PointsFormState, form: FormData): Promise<PointsFormState> {
  const { user } = await requireFeature('exam')
  const typed = latinDigits(String(form.get('points') ?? '').trim())
  const points = typed === '' ? null : /^\d{1,3}(?:[.,]\d)?$/.test(typed) ? Number(typed.replace(',', '.')) : Number.NaN
  if (Number.isNaN(points)) return { status: 'invalid' }
  if (!(await mockServiceFor(user).typePoints(mock, area, points))) return { status: 'invalid' }
  revalidatePath('/[locale]/exam/mock/[mock]', 'page')
  revalidatePath('/[locale]/exam/results', 'page')
  return { status: 'saved' }
}

/** The marks of a printed answer sheet (#151), `m-<number>` each: scored as a mock on screen, then its result. */
export async function typeSheetMarks(form: number, locale: string, _previous: { kind: 'failed' } | null, data: FormData): Promise<{ kind: 'failed' }> {
  const { user } = await requireFeature('exam')
  const marks = Object.fromEntries([...data.entries()].flatMap(([key, value]) => (/^m-\d+$/.test(key) && typeof value === 'string' && value ? [[key.slice(2), value]] : [])))
  let typed: Awaited<ReturnType<ReturnType<typeof mockServiceFor>['typeSheet']>>
  try {
    typed = await mockServiceFor(user).typeSheet(form, marks, new Date())
  } catch (error) {
    console.error(`The marks of an answer sheet could not be kept (${kindOf(error)}).`)
    return { kind: 'failed' }
  }
  if (typed.kind !== 'typed') return { kind: 'failed' }
  revalidatePath('/[locale]/exam/results', 'page')
  return redirect({ href: `/exam/mock/${typed.mock}`, locale: isLocale(locale) ? locale : defaultLocale })
}

/** `values`: what was typed, so that a sheet that is refused keeps it. */
export type SprechenSheetState = { status: 'idle' } | { status: 'invalid'; values: Record<string, string> }

/** The points of Sprechen by the official criteria, each typed in (#151); then the result of the mock. */
export async function rateMockSprechen(mock: number, locale: string, _previous: SprechenSheetState, form: FormData): Promise<SprechenSheetState> {
  const { user } = await requireFeature('exam')
  const values = Object.fromEntries(Object.keys(sprechenCriteria).map((criterion) => [criterion, String(form.get(criterion) ?? '')]))
  const sheet = Object.fromEntries(
    Object.entries(values).map(([criterion, value]) => {
      const typed = latinDigits(value.trim())
      return [criterion, /^\d{1,2}(?:[.,]\d)?$/.test(typed) ? Number(typed.replace(',', '.')) : null]
    }),
  )
  if (!(await mockServiceFor(user).rateSprechen(mock, sheet))) return { status: 'invalid', values }
  revalidatePath('/[locale]/exam/results', 'page')
  return redirect({ href: `/exam/mock/${mock}`, locale: isLocale(locale) ? locale : defaultLocale })
}
