/** What each navigation of an exam shows (#216), from the tabs the registry declares. */
import { examPath, examsHubPath } from './paths'
import { examKeys, exams, type ExamKey, type ExamTab } from './registry'

export interface ShownExamTab {
  href: string
  icon: 'exams' | ExamTab['icon']
  label: 'exams' | ExamTab['label']
  /** Whether the page at this address, without its locale, stands under the tab. */
  isCurrent: (pathname: string) => boolean
}

const below = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`)

function shownTab(exam: ExamKey, { covers, icon, label, path }: ExamTab): ShownExamTab {
  const home = exams[exam].home
  if (path === '') return { href: home, icon, label, isCurrent: (pathname) => pathname === home }
  const section = examPath(exam, covers ?? path)
  return { href: covers ? `${home}${path}` : section, icon, label, isCurrent: (pathname) => below(pathname, section) }
}

const hubTab: ShownExamTab = { href: examsHubPath, icon: 'exams', label: 'exams', isCurrent: (pathname) => pathname === examsHubPath }

/** The exam's own tabs, and for an account with more than one exam the hub, which lists them. */
export const examTabs = (exam: ExamKey, granted: readonly ExamKey[]): ShownExamTab[] => [
  ...exams[exam].tabs.map((tab) => shownTab(exam, tab)),
  ...(granted.length > 1 ? [hubTab] : []),
]

/** The exam whose page an address without its locale is; null for the hub and the rest of the site. */
export const examOfAddress = (pathname: string): ExamKey | null => examKeys.find((key) => below(pathname, exams[key].home)) ?? null
