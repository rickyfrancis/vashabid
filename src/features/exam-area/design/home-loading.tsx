'use client'

import { useTranslations } from 'next-intl'
import { createContext, type ReactNode, useContext } from 'react'

import { Card, Skeleton } from '@/components/ds'
import { ExamOverviewLoading } from '../loading-states'

const NewLook = createContext(false)

/** Says to the loading state below which look the page will have: the server decides, in the folder's layout. */
export function ExamHomeLook({ children, newLook }: { children: ReactNode; newLook: boolean }) {
  return <NewLook.Provider value={newLook}>{children}</NewLook.Provider>
}

/** Today, Practise or Progress while it loads, in the look the page will have. */
export function ExamHomeLoading({ cards }: { cards: number }) {
  const t = useTranslations('Common')
  if (!useContext(NewLook)) return <ExamOverviewLoading cards={cards} />
  return (
    <div className="ds-root ds-frame">
      <div className="ds-frame-body">
        <div aria-label={t('loading')} className="ds-frame-main" role="status">
          <span className="ds-sr-only">{t('loading')}</span>
          <Skeleton style={{ height: 40, width: '40%' }} />
          {Array.from({ length: cards }, (_, index) => (
            <Card className="ed-stack" key={index}>
              <Skeleton style={{ height: 24, width: '50%' }} />
              <Skeleton style={{ height: 18, width: '85%' }} />
              <Skeleton style={{ height: 44 }} />
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
