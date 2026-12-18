import type { ReactNode } from 'react'

import { PageContainer } from '@/components/layout/page-container'

/** One exam page under the area's navigation. */
export function ExamPageFrame({
  children,
  intro,
  lang,
  title,
}: {
  children: ReactNode
  intro?: ReactNode
  /** The title's language, where it is not the interface's: an exam topic's German name. */
  lang?: string
  title: string
}) {
  return (
    <PageContainer className="py-6 sm:py-10" size="narrow">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl" lang={lang}>
        {title}
      </h1>
      {intro ? <div className="mt-2 text-pretty leading-7 text-muted">{intro}</div> : null}
      <div className="mt-6 space-y-6">{children}</div>
    </PageContainer>
  )
}
