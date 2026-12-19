'use client'

import { useTranslations } from 'next-intl'
import { useInFrame } from '@/components/frame/shell-mode'
import { Skeleton as FrameSkeleton } from '@/components/ds'
import { PageContainer } from './page-container'
import { Card, Skeleton } from '@/components/ui'

/**
 * The skeleton of an ordinary page while it loads. Each folder of the site has it as its own `loading.tsx`, the exam
 * area and the catch-all excepted: one beside the layout would send every page below as found before it is known, so
 * an address with no page would answer 200, not 404 (#166).
 */
export function SiteLoading() {
  const t = useTranslations('Common')
  const inFrame = useInFrame()

  if (inFrame) {
    return (
      <div aria-label={t('loading')} className="ds-page" role="status" style={{ alignContent: 'start', minHeight: '100dvh' }}>
        <span className="sr-only">{t('loading')}</span>
        <FrameSkeleton style={{ display: 'block', height: 32, width: '60%' }} />
        <FrameSkeleton style={{ display: 'block', height: 160 }} />
        <FrameSkeleton style={{ display: 'block', height: 16 }} />
        <FrameSkeleton style={{ display: 'block', height: 16, width: '80%' }} />
      </div>
    )
  }

  return (
    <PageContainer className="flex-1 py-12 sm:py-16 lg:py-20">
      <div
        aria-label={t('loading')}
        className="w-full space-y-20 sm:space-y-24"
        role="status"
      >
        <span className="sr-only">{t('loading')}</span>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(20rem,0.88fr)] lg:items-end lg:gap-12">
          <div>
            <Skeleton className="h-4 w-44" />
            <Skeleton className="mt-6 h-16 w-full max-w-2xl sm:h-24" />
            <Skeleton className="mt-5 h-7 w-4/5 max-w-xl" />
          </div>
          <Card className="space-y-5 p-7 shadow-sm">
            <Skeleton className="size-11" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-5 w-5/6" />
          </Card>
        </div>

        <div>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-4 h-10 w-72 max-w-full" />
          <Card className="mt-8 space-y-5 p-8 shadow-sm sm:p-10">
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-14 w-3/5" />
            <Skeleton className="h-6 w-2/5" />
          </Card>
        </div>

        <div>
          <Skeleton className="h-4 w-44" />
          <Skeleton className="mt-4 h-10 w-80 max-w-full" />
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Card className="space-y-5 p-5 shadow-sm" key={index}>
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-9 w-3/5" />
                <Skeleton className="h-5 w-4/5" />
              </Card>
            ))}
          </div>
        </div>
      </div>
    </PageContainer>
  )
}
