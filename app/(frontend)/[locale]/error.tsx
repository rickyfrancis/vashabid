'use client'

import { useTranslations } from 'next-intl'
import { Button as FrameButton, EmptyState } from '@/components/ds'
import { useInFrame } from '@/components/frame/shell-mode'
import { PageContainer } from '@/components/layout'
import { Button, ErrorState } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  // For the boundary in the layout, which stands around the header too: an action there can be refused as well.
  if (isSessionEnded(error)) throw error

  const errors = useTranslations('Errors')
  const common = useTranslations('Common')
  const inFrame = useInFrame()

  if (inFrame) {
    return (
      <div className="ds-page" role="alert">
        <EmptyState action={<FrameButton onClick={reset}>{common('retry')}</FrameButton>} title={errors('genericTitle')}>{errors('unexpected')}</EmptyState>
      </div>
    )
  }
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
