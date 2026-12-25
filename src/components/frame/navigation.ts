import { examsOf, hasExam } from '@/features/account-features/features'
import { examPath, examsHubPath } from '@/features/exams/paths'

type NavUser = Parameters<typeof examsOf>[0]

export type NavName =
  | 'batches' | 'browseWords' | 'exams' | 'grammar' | 'home' | 'lid' | 'phrases' | 'practise' | 'progress' | 'review'
  | 'scenarios' | 'search' | 'siteProgress' | 'shadowing' | 'today' | 'translate' | 'words'

export interface NavItem {
  href: string
  name: NavName
}

const item = (href: string, name: NavName): NavItem => ({ href, name })

/**
 * The frame's navigation. `tabs` are the places of the bottom bar, the rail and the sidebar (an exam account's five, #172);
 * `more` are the other sections of the site, which stay reachable in the sidebar and the account sheet. An exam
 * account's Progress is its tab; the site's own progress page is linked from the general Home, so no name stands twice.
 * The five are the DTZ's (#213): "Leben in Deutschland" is among them only for an account that may use it, and an account
 * with only that has the site's own tabs, with it in the place of Grammar.
 */
export function frameNavigation(user: NavUser): { more: NavItem[]; tabs: NavItem[] } {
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
  // With more than one exam the hub, which lists them, is among the other sections (#215).
  const hub = examsOf(user).length > 1 ? [item(examsHubPath, 'exams')] : []
  const lid = hasExam(user, 'lid') ? [item(examPath('lid'), 'lid')] : []
  if (hasExam(user, 'dtz-b1')) {
    return {
      more: [item('/', 'home'), ...hub, item('/words', 'browseWords'), ...sections, item('/review', 'review')],
      tabs: [
        item(examPath('dtz-b1'), 'today'),
        item(examPath('dtz-b1', 'practise'), 'practise'),
        item(examPath('dtz-b1', 'words'), 'words'),
        ...lid,
        item(examPath('dtz-b1', 'results'), 'progress'),
      ],
    }
  }
  // A visitor has no app tabs: the signed-out header lists every section.
  if (!signedIn) return { more: [item('/', 'home'), item('/words', 'browseWords'), ...sections], tabs: [] }
  // The site's own words page is "Browse words" (/words); the exam account's Words is the exam word list.
  const tabs = [item('/', 'home'), item('/words', 'words'), item('/phrases', 'phrases'), ...(lid.length > 0 ? lid : [item('/grammar', 'grammar')])]
  const rest = sections.filter(({ href }) => !tabs.some((tab) => tab.href === href))
  tabs.push(item('/review', 'review'))
  return { more: [...rest, item('/progress', 'progress')], tabs }
}

/** Whether `href` is the page shown or a section above it. The exam start only counts for itself: its tabs are below it. */
export function isCurrentPage(pathname: string, href: string): boolean {
  if (href === '/' || href === examsHubPath || href === examPath('dtz-b1')) return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}
