import 'server-only'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { AppFrame } from '@/components/frame/app-frame'
import { buttonStyles } from '@/components/ui'
import type { Session } from '@/features/auth/types'
import { newDesign } from '@/features/design/rollout.server'
import { Link } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { ExamPageFrame } from '../exam-page-frame'
import { sheetServiceFor } from './service'
import { SheetLink } from './ui/sheet-link'
import { StartScreen, type Repeat } from './ui/start-screen'

function BackToPractise() {
  const t = useTranslations('ExamSheets')
  return (
    <Link className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4" href={examPath('dtz-b1', 'practise')}>
      {t('back')}
    </Link>
  )
}

/** The way to prepare tests, for those who may (#261). */
function ToPrepare() {
  const t = useTranslations('ExamSheets.prepare')
  return (
    <p>
      <SheetLink className={buttonStyles({ variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'sheets', 'prepare')}>{t('link')}</SheetLink>
    </p>
  )
}

/** The page in the frame of the design that is shown, as Practise is (#174). */
function Frame({ children, isNew }: { children: ReactNode; isNew: boolean }) {
  const t = useTranslations('ExamSheets')
  const content = (
    <>
      <BackToPractise />
      {children}
    </>
  )
  if (!isNew) return <ExamPageFrame intro={t('intro')} title={t('title')}>{content}</ExamPageFrame>
  return (
    <div className="ed-old-tokens">
      <AppFrame title={t('title')}>
        <p className="leading-7 text-muted">{t('intro')}</p>
        <div className="space-y-6">{content}</div>
      </AppFrame>
    </div>
  )
}

/** `again`: the sheet whose test is to be done once more, as its result asks. */
export async function sheetsPage({ user }: Session, again: string | string[] | undefined) {
  const service = sheetServiceFor(user)
  const [page, view, isNew] = await Promise.all([service.startPage(), typeof again === 'string' && /^\d{1,10}$/.test(again) ? service.view(Number(again)) : null, newDesign('exam', user)])
  const written = view?.writing ? { letter: true as const, letterTasks: view.writing.tasks } : {}
  const repeat: Repeat | undefined = view ? { ...written, parts: view.parts, test: view.test } : undefined
  return (
    <Frame isNew={isNew}>
      <StartScreen again={repeat} page={page} />
      {user.role === 'admin' ? <ToPrepare /> : null}
    </Frame>
  )
}
