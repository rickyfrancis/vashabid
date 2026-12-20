import { useTranslations } from 'next-intl'

import { FramedLoading } from '@/components/layout/framed-loading'
import { PageContainer } from '@/components/layout'
import { Card, Skeleton } from '@/components/ui'

export function BatchLoading() {
  const t = useTranslations('Common')

  return (
    <FramedLoading>
      <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
        <div aria-label={t('loading')} role="status">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="mb-7 h-10 w-32" />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_28rem]">
            <Card className="space-y-5 p-10">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-16 w-3/5" />
              <Skeleton className="h-6 w-2/5" />
            </Card>
            <Card className="space-y-5 p-7">
              <Skeleton className="h-7 w-3/5" />
              <Skeleton className="h-12 w-full" />
            </Card>
          </div>
          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }, (_, index) => (
              <Card className="space-y-2 p-4" key={index}>
                <Skeleton className="h-6 w-3/5" />
                <Skeleton className="h-4 w-2/5" />
              </Card>
            ))}
          </div>
        </div>
      </PageContainer>
    </FramedLoading>
  )
}
