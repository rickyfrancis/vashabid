import {
  AudioLines, BookA, CalendarCheck, ChartNoAxesColumn, Dumbbell, GraduationCap, House, Landmark, Languages, Layers,
  LibraryBig, MessagesSquare, NotebookPen, Quote, Repeat, Search, type LucideIcon,
} from 'lucide-react'

import type { NavName } from './navigation'

export const navIcons: Record<NavName, LucideIcon> = {
  batches: Layers,
  browseWords: LibraryBig,
  exams: GraduationCap,
  grammar: NotebookPen,
  home: House,
  lid: Landmark,
  phrases: Quote,
  practise: Dumbbell,
  progress: ChartNoAxesColumn,
  review: Repeat,
  scenarios: MessagesSquare,
  search: Search,
  shadowing: AudioLines,
  siteProgress: ChartNoAxesColumn,
  today: CalendarCheck,
  translate: Languages,
  words: BookA,
}
