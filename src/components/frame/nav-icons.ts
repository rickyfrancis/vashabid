import {
  AudioLines, BookA, ChartNoAxesColumn, House, Landmark, Languages, Layers, LibraryBig, MessagesSquare, NotebookPen,
  Quote, Repeat, Search, type LucideIcon,
} from 'lucide-react'
import { createElement } from 'react'

import { examTabIcons } from '@/features/exams/tab-icons'
import type { NavItem, NavName } from './navigation'

// The exams' own tabs bring their icons from the registry.
const siteIcons: Record<Exclude<NavName, 'cards' | 'exams' | 'overview' | 'practise' | 'quiz' | 'results' | 'test' | 'today'>, LucideIcon> = {
  batches: Layers,
  browseWords: LibraryBig,
  grammar: NotebookPen,
  home: House,
  lid: Landmark,
  phrases: Quote,
  progress: ChartNoAxesColumn,
  review: Repeat,
  scenarios: MessagesSquare,
  search: Search,
  shadowing: AudioLines,
  siteProgress: ChartNoAxesColumn,
  translate: Languages,
  words: BookA,
}

/** The icon of a place of the frame's navigation. */
export const NavIcon = ({ item: { icon, name } }: { item: Pick<NavItem, 'icon' | 'name'> }) =>
  createElement(icon ? examTabIcons[icon] : siteIcons[name as keyof typeof siteIcons], { 'aria-hidden': true, className: 'ds-icon' })
