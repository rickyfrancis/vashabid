import { useTranslations } from 'next-intl'

import { FramedLoading } from '@/components/layout/framed-loading'
import { PageContainer } from '@/components/layout/page-container'
import { Card, Skeleton } from '@/components/ui'

/**
 * The frame of an exam page while it loads (#166): the same container, title and spacing as `ExamPageFrame`, so that
 * the page that follows takes its place without moving what is around it.
 */
function ExamLoadingFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations('Common')
  return (
    <FramedLoading>
      <PageContainer className="py-6 sm:py-10" size="narrow">
        <div aria-label={t('loading')} role="status">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-9 w-2/3 sm:h-10" />
          <Skeleton className="mt-2 h-7 w-5/6" />
          <div className="mt-6 space-y-6">{children}</div>
        </div>
      </PageContainer>
    </FramedLoading>
  )
}

/** An overview of the exam area while it loads: as many cards as the page usually shows, about as tall. */
export function ExamOverviewLoading({ cards = 4 }: { cards?: number }) {
  return (
    <ExamLoadingFrame>
      {Array.from({ length: cards }, (_, index) => (
        <Card className="space-y-4 p-5" key={index}>
          <Skeleton className="h-7 w-1/2" />
          <Skeleton className="h-5 w-5/6" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-11 w-full sm:w-48" />
        </Card>
      ))}
    </ExamLoadingFrame>
  )
}

/** A task of the exam area while it loads: what it is about and the way to begin it. */
export function ExamTaskLoading() {
  return (
    <ExamLoadingFrame>
      <Card className="space-y-4 p-5">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-5/6" />
        <Skeleton className="h-5 w-2/3" />
      </Card>
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </ExamLoadingFrame>
  )
}
