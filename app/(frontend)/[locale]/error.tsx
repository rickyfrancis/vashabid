'use client'

import { useTranslations } from 'next-intl'
import { PageContainer } from '@/components/layout'
import { Button, ErrorState } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  // For the boundary in the layout, which stands around the header too: an action there can be refused as well.
  if (isSessionEnded(error)) throw error

  const errors = useTranslations('Errors')
  const common = useTranslations('Common')

  return (
    <PageContainer className="flex flex-1 items-center py-20" size="narrow">
      <ErrorState
        action={<Button onClick={reset}>{common('retry')}</Button>}
        className="w-full"
        description={errors('unexpected')}
        title={errors('genericTitle')}
      />
    </PageContainer>
  )
}
