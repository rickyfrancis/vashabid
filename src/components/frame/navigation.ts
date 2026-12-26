import { examsOf, hasExam } from '@/features/account-features/features'
import { examPath, examsHubPath } from '@/features/exams/paths'
import { exams } from '@/features/exams/registry'
import { examOfAddress, examTabs, type ShownExamTab } from '@/features/exams/tabs'

type NavUser = Parameters<typeof examsOf>[0]

export type NavName =
  | 'batches' | 'browseWords' | 'grammar' | 'home' | 'lid' | 'phrases' | 'progress' | 'review' | 'scenarios' | 'search'
  | 'siteProgress' | 'shadowing' | 'translate' | 'words' | ShownExamTab['label']

export interface NavItem {
  href: string
  name: NavName
  /** An exam's tab brings its icon and says itself when it is current (#216); the site's places go by name and address. */
  icon?: ShownExamTab['icon']
  isCurrent?: (pathname: string) => boolean
}

const item = (href: string, name: NavName): NavItem => ({ href, name })

/**
 * The frame's navigation on the page at `pathname` (without its locale). `tabs` are the places of the bottom bar, the
 * rail and the sidebar; `more` are the other sections of the site, which stay reachable in the sidebar and the account
 * sheet. The tabs are those of the exam one is in, or else of the account's first exam, as the registry declares them
 * (#216); an exam account's Progress is such a tab, so the site's own progress page is linked from the general Home.
 * An account with only "Leben in Deutschland" has the site's own tabs outside that exam, with it in the place of Grammar.
 */
export function frameNavigation(user: NavUser, pathname = '/'): { more: NavItem[]; tabs: NavItem[] } {
  const signedIn = Boolean(user)
  const sections = [
    item('/batches', 'batches'),
    item('/phrases', 'phrases'),
    item('/grammar', 'grammar'),
    item('/scenarios', 'scenarios'),
    item('/shadowing', 'shadowing'),
    item('/search', 'search'),
    item('/translate', 'translate'),
  ]
  const granted = examsOf(user)
  const here = examOfAddress(pathname)
  const shownExam = here && granted.includes(here) ? here : hasExam(user, 'dtz-b1') ? 'dtz-b1' : null
  if (shownExam) {
    // Without the DTZ no tab of another exam stands for Progress: the site's own page stays listed.
    const progress = hasExam(user, 'dtz-b1') ? [] : [item('/progress', 'progress')]
    return {
      more: [item('/', 'home'), item('/words', 'browseWords'), ...sections, item('/review', 'review'), ...progress],
      tabs: examTabs(shownExam, granted).map(({ href, icon, isCurrent, label }) => ({ href, icon, isCurrent, name: label })),
    }
  }
  // A visitor has no app tabs: the signed-out header lists every section.
  if (!signedIn) return { more: [item('/', 'home'), item('/words', 'browseWords'), ...sections], tabs: [] }
  // The site's own words page is "Browse words" (/words); the exam account's Words is the exam word list.
  const tabs = [item('/', 'home'), item('/words', 'words'), item('/phrases', 'phrases'), granted.includes('lid') ? item(examPath('lid'), 'lid') : item('/grammar', 'grammar')]
  const rest = sections.filter(({ href }) => !tabs.some((tab) => tab.href === href))
  tabs.push(item('/review', 'review'))
  return { more: [...rest, item('/progress', 'progress')], tabs }
}

/** Whether `href` is the page shown or a section above it. The hub and an exam's home only count for themselves. */
export function isCurrentPage(pathname: string, href: string): boolean {
  if (href === '/' || href === examsHubPath || href === exams['dtz-b1'].home) return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}

export const isCurrentItem = (pathname: string, { href, isCurrent }: NavItem): boolean => isCurrent?.(pathname) ?? isCurrentPage(pathname, href)

/**
 * The pages worth fetching ahead of a tap: those of the tabs, each once (two tabs may lead to places of one page), and
 * the homes of the account's other exams, which the switcher and Today lead to (#216).
 */
export const pagesAhead = (user: NavUser, tabs: readonly NavItem[]): string[] => [
  ...new Set([...tabs.map(({ href }) => href.split(/[?#]/)[0]), ...examsOf(user).map((key) => exams[key].home)]),
]
