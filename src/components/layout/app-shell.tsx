import { useTranslations } from 'next-intl'
import { Footer } from './footer'
import { examsOf } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import { ExamHeader } from '@/features/exam-area/exam-header'
import { HeaderSwitch } from '@/features/exam-area/header-switch'
import { Header } from './header'

export function AppShell({
  children,
  home = '/',
  notice,
  session,
}: {
  children: React.ReactNode
  /** The address of the account's start page (#213): the logo leads there. */
  home?: string
  /** Shown between the header and every page. */
  notice?: React.ReactNode
  session: Session | null
}) {
  const shell = useTranslations('Shell')
  const granted = examsOf(session?.user)

  return (
    <div className="workbook-canvas flex min-h-dvh flex-col">
      <a
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-lg bg-brand-800 px-4 py-3 font-semibold text-white shadow-lg transition focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-focus focus:ring-offset-2"
        href="#main-content"
      >
        {shell('skipToContent')}
      </a>
      {granted.length > 0 ? (
        <HeaderSwitch exam={<ExamHeader granted={granted} />} site={<Header home={home} session={session} />} />
      ) : (
        <Header home={home} session={session} />
      )}
      {notice}
      <main className="relative z-10 flex flex-1 flex-col" id="main-content">
        {children}
      </main>
      <Footer home={home} />
    </div>
  )
}
