import { PageContainer } from '@/components/layout/page-container'
import { ExamIdentity } from '@/features/exams/exam-identity'
import type { ExamKey } from '@/features/exams/registry'
import { LanguageSwitcher } from '@/features/i18n/language-switcher'
import { ExamNav } from './exam-nav'

/** What stands above the exam area instead of the site's header (#136): which exam (#216), the way out and the language. */
export function ExamHeader({ granted }: { granted: readonly ExamKey[] }) {
  return (
    <>
      <header className="relative z-20 border-b border-border bg-surface" data-testid="exam-header">
        <PageContainer className="flex items-end justify-between gap-4 py-3" size="narrow">
          <ExamIdentity granted={granted} />
          <LanguageSwitcher />
        </PageContainer>
      </header>
      <ExamNav granted={granted} />
    </>
  )
}
