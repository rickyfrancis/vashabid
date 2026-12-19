import { useTranslations } from 'next-intl'
import { Footer } from './footer'
import { hasFeature } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import { ExamHeader } from '@/features/exam-area/exam-header'
import { HeaderSwitch } from '@/features/exam-area/header-switch'
import { Header } from './header'

export function AppShell({
  children,
  examHome = false,
  notice,
  session,
}: {
  children: React.ReactNode
  /** The account's goal is the exam: the exam overview is its home (#170). */
  examHome?: boolean
  /** Shown between the header and every page. */
  notice?: React.ReactNode
  session: Session | null
}) {
  const shell = useTranslations('Shell')

  return (
    <div className="workbook-canvas flex min-h-dvh flex-col">
      <a
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-lg bg-brand-800 px-4 py-3 font-semibold text-white shadow-lg transition focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-focus focus:ring-offset-2"
        href="#main-content"
      >
        {shell('skipToContent')}
      </a>
      {hasFeature(session?.user, 'exam') ? (
        <HeaderSwitch exam={<ExamHeader />} site={<Header examHome={examHome} session={session} />} />
      ) : (
        <Header examHome={examHome} session={session} />
      )}
      {notice}
      <main className="relative z-10 flex flex-1 flex-col" id="main-content">
        {children}
      </main>
      <Footer />
    </div>
  )
}
