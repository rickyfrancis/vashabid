import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout/page-container'
import type { ExamKey } from '@/features/exams/registry'
import { LanguageSwitcher } from '@/features/i18n/language-switcher'
import { Link } from '@/features/i18n/navigation'
import { ExamNav } from './exam-nav'

/** What stands above the exam area instead of the site's header (#136): where one is, the way out and the language. */
export function ExamHeader({ granted }: { granted: readonly ExamKey[] }) {
  const t = useTranslations('ExamArea')

  return (
    <>
      <header className="relative z-20 border-b border-border bg-surface" data-testid="exam-header">
        <PageContainer className="flex items-end justify-between gap-4 py-3" size="narrow">
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold tracking-tight text-foreground">{t('area')}</p>
            <Link
              className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-700 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-300"
              href="/"
            >
              {t('restOfSite')}
            </Link>
          </div>
          <LanguageSwitcher />
        </PageContainer>
      </header>
      <ExamNav granted={granted} />
    </>
  )
}
