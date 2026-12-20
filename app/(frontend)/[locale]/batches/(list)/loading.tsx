import { useTranslations } from 'next-intl'

import { FramedLoading } from '@/components/layout/framed-loading'
import { PageContainer } from '@/components/layout'
import { Card, Skeleton } from '@/components/ui'

export default function BatchListLoading() {
  const t = useTranslations('Common')

  return (
    <FramedLoading>
      <PageContainer className="flex-1 py-12 sm:py-16 lg:py-20">
        <div aria-label={t('loading')} role="status">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-5 h-16 w-4/5 max-w-2xl" />
          <Skeleton className="mt-5 h-7 w-3/5 max-w-xl" />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <Card className="space-y-3 p-5" key={index}>
                <Skeleton className="h-6 w-10" />
                <Skeleton className="h-7 w-4/5" />
                <Skeleton className="h-4 w-full" />
              </Card>
            ))}
          </div>
          <Skeleton className="mt-12 h-96 w-full" />
        </div>
      </PageContainer>
    </FramedLoading>
  )
}
