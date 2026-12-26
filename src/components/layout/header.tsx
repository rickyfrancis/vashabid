import {
  AudioLines,
  BookMarked,
  GraduationCap,
  Languages,
  Layers,
  LibraryBig,
  MessagesSquare,
  NotebookPen,
  Quote,
  Search,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { AccountMenu } from '@/features/auth/account-menu'
import { examsOf } from '@/features/account-features/features'
import { examsHubPath } from '@/features/exams/paths'
import { exams } from '@/features/exams/registry'
import type { Session } from '@/features/auth/types'
import { LanguageSwitcher } from '@/features/i18n/language-switcher'
import { Link } from '@/features/i18n/navigation'
import { SupportModeSwitcher } from '@/features/i18n/support-mode-switcher'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'
import { Badge } from '../ui'
import { PageContainer } from './page-container'

/**
 * One definition of the header link chrome.
 *
 * The same string was written out five times before the account controls made
 * it six. `cn` is a plain join with no conflict resolution, so near-duplicate
 * copies drifting apart would resolve by stylesheet order rather than intent.
 */
const navLinkStyles =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface-muted px-4 text-sm font-semibold text-foreground transition hover:border-brand-300 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:border-brand-700'

export function Header({ home: startHref = '/', session }: { home?: string; session: Session | null }) {
  const home = useTranslations('Home')
  // The one exam of the account, or the hub where there are more (#215).
  const [firstExam, secondExam] = examsOf(session?.user)
  const examLink = secondExam ? examsHubPath : firstExam && exams[firstExam].home
  const navigation = useTranslations('Navigation')

  return (
    <header
      className="relative z-20 border-b border-border bg-surface/95 shadow-sm backdrop-blur"
      data-testid="site-header"
    >
      <PageContainer>
        <div className="grid gap-5 py-5 lg:grid-cols-[minmax(12rem,0.65fr)_minmax(32rem,1.35fr)] lg:items-end lg:gap-10 lg:py-6">
          <div>
            <div className="flex items-center justify-between gap-4">
              <Link
                aria-label={`Vashabid. ${navigation(startHref === '/' ? 'home' : 'examHome')}`}
                className="group inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-surface"
                href={startHref}
              >
                <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white shadow-sm transition group-hover:-rotate-2 dark:bg-brand-300 dark:text-brand-950">
                  <BookMarked aria-hidden="true" size={20} strokeWidth={1.8} />
                </span>
                <span className="font-display text-3xl font-semibold tracking-tight text-foreground">
                  Vashabid<span className="text-accent-600 dark:text-accent-300">.</span>
                </span>
              </Link>
              <Badge className="gap-1" tone="accent">
                {home('targetLanguage')}:
                <span lang="de">{home('german')}</span>
              </Badge>
            </div>
            <nav
              aria-label={navigation('primary')}
              className="mt-4 flex flex-wrap gap-2"
            >
              {examLink ? (
                <Link className={navLinkStyles} href={examLink}>
                  <GraduationCap aria-hidden="true" size={17} strokeWidth={1.8} />
                  {navigation(secondExam ? 'exams' : 'exam')}
                </Link>
              ) : null}
              <Link
                className={navLinkStyles}
                href="/words"
              >
                <LibraryBig aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('words')}
              </Link>
              <Link
                className={navLinkStyles}
                href="/batches"
              >
                <Layers aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('batches')}
              </Link>
              <Link
                className={navLinkStyles}
                href="/phrases"
              >
                <Quote aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('phrases')}
              </Link>
              <Link
                className={navLinkStyles}
                href="/grammar"
              >
                <NotebookPen aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('grammar')}
              </Link>
              <Link
                className={navLinkStyles}
                href="/scenarios"
              >
                <MessagesSquare
                  aria-hidden="true"
                  size={17}
                  strokeWidth={1.8}
                />
                {navigation('scenarios')}
              </Link>
              <ShadowingLink className={navLinkStyles}>
                <AudioLines aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('shadowing')}
              </ShadowingLink>
              <Link
                className={navLinkStyles}
                href="/search"
              >
                <Search aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('search')}
              </Link>
              <Link
                className={navLinkStyles}
                href="/translate"
              >
                <Languages aria-hidden="true" size={17} strokeWidth={1.8} />
                {navigation('translate')}
              </Link>
            </nav>
          </div>

          <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-[minmax(12rem,0.7fr)_minmax(20rem,1.3fr)] sm:items-start lg:border-l lg:border-t-0 lg:pb-0 lg:pl-8 lg:pt-0">
            <LanguageSwitcher />
            <SupportModeSwitcher />
            <div className="sm:col-span-2">
              <AccountMenu linkClassName={navLinkStyles} session={session} />
            </div>
          </div>
        </div>
      </PageContainer>
    </header>
  )
}
