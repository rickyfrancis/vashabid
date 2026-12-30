'use client'

import { ChevronLeft, Printer } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useLayoutEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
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
import { SheetIsOpen } from './sheet-layout'
import { SheetLink } from './sheet-link'
import { SheetVideo } from './sheet-video'
import { useIsReady } from './use-is-ready'

/**
 * One answer sheet: answered, checked, or finished with its score (#256). The video of a YouTube test is here, above
 * those three, so that handing in neither stops it nor loads it anew (#257).
 */
export function SheetScreen({ view }: { view: SheetView }) {
  const t = useTranslations('ExamSheets.bar')
  const print = useTranslations('ExamSheets.print')
  const isReady = useIsReady()
  const [look, setLook] = useState<SheetLook>(view.look)
  /** How often the check was not ended because the key had changed under it. */
  const [sentBack, setSentBack] = useState(0)
  /** How often a hand-in was not taken, as a box of Schreiben was missing (#260). */
  const [anew, setAnew] = useState(0)
  const videoId = view.test.source === 'youtube' ? view.test.videoId : null
  const player = useVideoPlayer(videoId)
  useOwnPolicy(videoId ? showsVideoOn : null)
  // Set after the first step's heading has looked: that one belongs to opening the page.
  const isOpen = useRef(false)
  useLayoutEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
    }
  }, [])

  function choose(next: SheetLook) {
    setLook(next)
    void setSheetLook(view.id, next)
  }

  return (
    <div className="as-screen">
      <div className="as-bar">
        <div className="as-bar-title">
          <SheetLink className="as-back gap-1 font-semibold text-foreground underline underline-offset-4" href={examPath('dtz-b1', 'practise', 'sheets')}>
            <ChevronLeft aria-hidden="true" size={18} />
            {t('back')}
          </SheetLink>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-3xl">{view.test.name}</h1>
        </div>
        <Button className="as-print" disabled={!isReady} onClick={() => window.print()} variant="secondary">
          <Printer aria-hidden="true" size={18} />
          {print('button')}
        </Button>
        <fieldset className="as-seg" disabled={!isReady}>
          <legend className="pb-1 text-sm text-muted">{t('look')}</legend>
          <div className="text-foreground">
            {sheetLooks.map((each) => (
              <button aria-pressed={look === each} key={each} onClick={() => choose(each)} type="button">{t(each)}</button>
            ))}
          </div>
        </fieldset>
      </div>
      <SheetIsOpen value={isOpen}>
        <div className="as-app" data-video={videoId ? '' : undefined}>
          {videoId ? <SheetVideo address={view.test.address} player={player} /> : null}
          {view.state === 'answering' ? <AnsweringSheet key={anew} look={look} moment={player.moment} onAnew={() => setAnew((count) => count + 1)} view={view} wasRefused={anew > 0} /> : null}
          {/* Afresh whenever the key is another: the page keeps nothing of what it showed. */}
          {view.state === 'checking' ? (
            <CheckingSheet hasKeyChanged={sentBack > 0} key={`${sentBack} ${JSON.stringify(view.key)}`} look={look} onKeyChanged={() => setSentBack((count) => count + 1)} view={view} />
          ) : null}
          {view.state === 'finished' ? <FinishedSheet look={look} onReplay={videoId && player.stage !== 'failed' ? player.playFrom : undefined} view={view} /> : null}
        </div>
      </SheetIsOpen>
    </div>
  )
}
