'use client'

import { ExternalLink, Play } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRef } from 'react'

import { Button } from '@/components/ui'
import type { VideoPlayer } from '../video/use-video-player'
import { useIsReady } from './use-is-ready'

/**
 * The video of a YouTube test on its sheet (#257). Before the tap on play it is a plain button of the site's own: no
 * picture from YouTube, which would be a request to it. Afterwards YouTube's player, with its own controls and nothing
 * on top of it. Where it can't play here, the sheet says why and offers the video on YouTube.
 */
export function SheetVideo({ address, player }: { address: string; player: VideoPlayer }) {
  const t = useTranslations('ExamSheets')
  const { box, play, problem, stage } = player
  const video = useRef<HTMLDivElement>(null)
  const isReady = useIsReady()
  /** The button tapped goes away: the focus stays with the video, and its status says what happens. */
  function start() {
    video.current?.focus({ preventScroll: true })
    play()
  }
  return (
    <div aria-label={t('video.title')} className="as-video" data-state={stage} ref={video} role="group" tabIndex={-1}>
      {/* The box of the player stays in the page whatever is shown, so that a player can go into it again. */}
      <div className="as-screenbox" hidden={stage === 'failed'}>
        {/* Said by the status below, which is there also while this box is not. */}
        {stage === 'loading' ? <p aria-hidden="true" className="as-loading">{t('video.loading')}</p> : null}
        <div className="as-player" ref={box} />
        {stage === 'idle' ? (
          <button className="as-play" disabled={!isReady} onClick={start} type="button">
            <span aria-hidden="true" className="as-play-mark">
              <Play size={26} />
            </span>
            <span className="font-semibold">{t('video.play')}</span>
            <span aria-hidden="true" className="text-sm">{t('video.from')}</span>
          </button>
        ) : null}
      </div>
      <div aria-label={t('video.title')} role="status">
        {stage === 'loading' ? <span className="sr-only">{t('video.loading')}</span> : null}
        {problem ? <p className="font-semibold text-foreground">{t(`video.${problem}`)}</p> : null}
      </div>
      {stage === 'failed' ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* What YouTube has refused or removed stays so; the rest may work a second time. */}
          {problem === 'offline' || problem === 'cantPlay' ? <Button onClick={start} variant="secondary">{t('video.retry')}</Button> : null}
          <a className="inline-flex min-h-11 items-center gap-2 font-semibold text-foreground underline underline-offset-4" href={address} rel="noopener noreferrer" target="_blank">
            {t('video.open')}
            <ExternalLink aria-hidden="true" size={16} />
            <span className="sr-only"> ({t('bar.newTab')})</span>
          </a>
        </div>
      ) : null}
    </div>
  )
}
