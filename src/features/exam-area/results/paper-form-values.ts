import type { LevelArea } from '@/features/exam/parts'
import type { Day } from '../days'
import type { Paper } from './paper'

/** A practice exam as its form's fields hold it. */
export type PaperFormValues = Record<'day' | 'name' | LevelArea, string>

const typed = (points: null | number) => (points === null ? '' : String(points))

export const formValuesOf = ({ day, name, points }: Paper): PaperFormValues => ({
  day,
  'hoeren-lesen': typed(points['hoeren-lesen']),
  name: name ?? '',
  schreiben: typed(points.schreiben),
  sprechen: typed(points.sprechen),
})

export const emptyFormValues = (today: Day): PaperFormValues => ({ day: today, 'hoeren-lesen': '', name: '', schreiben: '', sprechen: '' })

/** What the exam calls its level areas. */
export const germanAreaNames: Record<LevelArea, string> = { 'hoeren-lesen': 'Hören + Lesen', schreiben: 'Schreiben', sprechen: 'Sprechen' }
