import {
  BookA, CalendarCheck, ChartNoAxesColumn, CircleHelp, ClipboardCheck, Dumbbell, GraduationCap, Landmark, Layers, type LucideIcon,
} from 'lucide-react'

import type { ShownExamTab } from './tabs'

export const examTabIcons: Record<ShownExamTab['icon'], LucideIcon> = {
  book: BookA,
  calendar: CalendarCheck,
  chart: ChartNoAxesColumn,
  clipboard: ClipboardCheck,
  dumbbell: Dumbbell,
  exams: GraduationCap,
  landmark: Landmark,
  layers: Layers,
  question: CircleHelp,
}
