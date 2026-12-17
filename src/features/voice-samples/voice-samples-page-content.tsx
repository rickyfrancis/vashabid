import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout/page-container'
import type { SentSample } from './types'
import { VoiceSamples } from './voice-samples'

/** The page for voice samples (#133), with those the learner has sent. */
export function VoiceSamplesPageContent({ samples }: { samples: readonly SentSample[] }) {
  const t = useTranslations('VoiceSamples')
  return (
    <PageContainer className="flex-1 py-8 sm:py-14" size="narrow">
      <div className="mx-auto max-w-3xl" data-testid="voice-samples-page">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{t('title')}</h1>
        <p className="mb-6 mt-3 text-base leading-7 text-muted sm:mb-8">{t('intro')}</p>
        <VoiceSamples initial={samples} />
      </div>
    </PageContainer>
  )
}
