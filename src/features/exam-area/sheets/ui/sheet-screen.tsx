'use client'

import { ChevronLeft } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { examPath } from '@/features/exams/paths'
import { showsVideoOn } from '@/lib/security-headers'
import { useOwnPolicy } from '../../use-own-policy'
import { setSheetLook } from '../actions'
import { sheetLooks, type SheetLook } from '../looks'
import type { SheetView } from '../types'
import { useVideoPlayer } from '../video/use-video-player'
import { AnsweringSheet } from './answering-sheet'
import { CheckingSheet } from './checking-sheet'
import { FinishedSheet } from './finished-sheet'
import { SheetVideo } from './sheet-video'

/**
 * One answer sheet: answered, checked, or finished with its score (#256). The video of a YouTube test is here, above
 * those three, so that handing in neither stops it nor loads it anew (#257).
 */
export function SheetScreen({ view }: { view: SheetView }) {
  const t = useTranslations('ExamSheets.bar')
  const locale = useLocale()
  const [look, setLook] = useState<SheetLook>(view.look)
  const videoId = view.test.source === 'youtube' ? view.test.videoId : null
  const player = useVideoPlayer(videoId)
  useOwnPolicy(videoId ? showsVideoOn : null)
  const startPage = examPath('dtz-b1', 'practise', 'sheets')

  function choose(next: SheetLook) {
    setLook(next)
    void setSheetLook(view.id, next)
  }

  return (
    <div className="as-screen">
      <div className="as-bar">
        <div className="as-bar-title">
          {/* Loaded anew: the start page asks for the location, and this page was not loaded with that leave (#257). */}
          <a className="as-back gap-1 font-semibold text-foreground underline underline-offset-4" href={`/${locale}${startPage}`}>
            <ChevronLeft aria-hidden="true" size={18} />
            {t('back')}
          </a>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{view.test.name}</h1>
        </div>
        <fieldset className="as-seg">
          <legend className="pb-1 text-sm text-muted">{t('look')}</legend>
          <div className="text-foreground">
            {sheetLooks.map((each) => (
              <button aria-pressed={look === each} key={each} onClick={() => choose(each)} type="button">{t(each)}</button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="as-app" data-video={videoId ? '' : undefined}>
        {videoId ? <SheetVideo address={view.test.address} player={player} /> : null}
        {view.state === 'answering' ? <AnsweringSheet look={look} moment={player.moment} view={view} /> : null}
        {view.state === 'checking' ? <CheckingSheet look={look} view={view} /> : null}
        {view.state === 'finished' ? <FinishedSheet look={look} onReplay={videoId && player.stage !== 'failed' ? player.playFrom : undefined} view={view} /> : null}
      </div>
    </div>
  )
}
