'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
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
