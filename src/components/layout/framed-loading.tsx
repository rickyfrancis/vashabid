'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ds'
import { useInFrame } from '@/components/frame/shell-mode'

/** A loading state with two looks (#184): inside the new frame the frame's skeleton, outside it what it is given. */
export function FramedLoading({ children }: { children: ReactNode }) {
  const t = useTranslations('Common')
  if (!useInFrame()) return children
  return (
    <div aria-label={t('loading')} className="ds-page" role="status" style={{ alignContent: 'start', minHeight: '100dvh' }}>
      <span className="ds-sr-only">{t('loading')}</span>
      <Skeleton style={{ display: 'block', height: 32, width: '60%' }} />
      <Skeleton style={{ display: 'block', height: 160 }} />
      <Skeleton style={{ display: 'block', height: 16 }} />
      <Skeleton style={{ display: 'block', height: 16, width: '80%' }} />
    </div>
  )
}
