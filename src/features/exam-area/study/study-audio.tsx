'use client'

import { Square, Volume2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'

import { letterHref } from './progress'
import { Button, Notice } from '@/components/ds'
import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { playsOwnAudioOn } from '@/lib/security-headers'

/**
 * Listening to a study letter (#197): `StudyAudio` holds the one audio element of the page; `ReadLetterButton`,
 * `SentenceAudioButton` and `useReadingMark` are placed where the letter is shown. A sentence without a recording has no
 * button, and outside `StudyAudio` they show nothing.
 */

interface Player {
  /** The sentence being played, and whether as part of the whole letter. */
  now: null | { id: string; reading: boolean }
  failed: boolean
  has: (id: string) => boolean
  /** Whether the letter has a recording to read it with. */
  readable: boolean
  play: (id: string) => void
  read: () => void
  stop: () => void
}

const PlayerContext = createContext<null | Player>(null)

/** The letter from greeting to sign-off; the A2 versions are not part of it. */
const inReadingOrder = ({ closing, greeting, opening, sections, signOff }: StudyLetter): StudySentence[] => [
  greeting,
  ...opening,
  ...sections.flatMap(({ sentences }) => sentences),
  ...closing,
  signOff,
]

export function StudyAudio({ children, letter }: { children: ReactNode; letter: StudyLetter }) {
  return (
    <LetterAudio key={letter.key} letter={letter}>
      {children}
    </LetterAudio>
  )
}

function LetterAudio({ children, letter }: { children: ReactNode; letter: StudyLetter }) {
  const locale = useLocale()
  const t = useTranslations('ExamStudyAudio')
  const audio = useRef<HTMLAudioElement>(null)
  const [now, setNow] = useState<Player['now']>(null)
  const [failed, setFailed] = useState(false)
  /** Which request to play this is: an answer to an earlier one is of no interest. */
  const request = useRef(0)
  /** Whether a button here asked for the sound that plays: a resume from outside is not that. */
  const asked = useRef(false)

  const read = inReadingOrder(letter)
  const spoken = new Set([...read, ...letter.sections.flatMap(({ a2 }) => a2)].filter((sentence) => sentence.audio).map(({ id }) => id))
  const order = read.map(({ id }) => id).filter((id) => spoken.has(id))
  const any = spoken.size > 0

  const stop = useCallback(() => {
    asked.current = false
    request.current++
    audio.current?.pause()
    setNow(null)
  }, [])
  const fail = () => {
    stop()
    setFailed(true)
  }

  /** Called straight from a click or from the end of the sentence before: browsers play only then. */
  const start = (id: string, reading: boolean) => {
    const element = audio.current
    if (!element) return
    const mine = ++request.current
    asked.current = true
    setFailed(false)
    setNow({ id, reading })
    element.src = `/${locale}${letterHref(letter.key)}/audio/${id}`
    element.play()?.catch((error: unknown) => {
      // Another sentence was asked for before this one began, or this one is no longer the one wanted.
      if (mine === request.current && (error as Error).name !== 'AbortError') fail()
    })
  }

  /**
   * A pause that nobody here asked for, as by a headset or a call, also while the clip is still loading: the clip is not
   * over. The sound of one clip is never paused by the change to the next, which fires none.
   */
  const outsidePause = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (event.currentTarget.ended) return
    asked.current = false
    request.current++
    setNow(null)
  }

  /** What a media key starts again after that would play with no mark, no Stop button and no end: it is stopped. */
  const outsidePlay = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!asked.current) event.currentTarget.pause()
  }

  const ended = () => {
    const next = now?.reading ? order[order.indexOf(now.id) + 1] : undefined
    if (next) start(next, true)
    else {
      asked.current = false
      setNow(null)
    }
  }

  // Nothing plays on after the page is left, or hidden to be shown again later.
  useEffect(() => {
    const element = audio.current
    return () => {
      element?.pause()
      setNow(null)
    }
  }, [])

  const isPlaying = now !== null
  useEffect(() => {
    if (!isPlaying) return
    const onKey = (event: KeyboardEvent) => {
      // In a dialog, Escape closes the dialog.
      if (event.key === 'Escape' && !(event.target as Element).closest?.('dialog')) stop()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isPlaying, stop])

  // The browser keeps the policy of the page it loaded (`useOwnAudioPolicy`). Only a letter with recordings needs it,
  // and offline the page can't be loaded again.
  useEffect(() => {
    const [loaded] = performance.getEntriesByType?.('navigation') ?? []
    if (!any || !navigator.onLine || !loaded) return
    const at = new URL(loaded.name).pathname
    // Loading the page again at the address it was loaded at changes nothing, so it must not go on and on.
    if (!playsOwnAudioOn(at) && at !== window.location.pathname) window.location.reload()
  }, [any])

  const player: Player = {
    failed,
    has: (id) => spoken.has(id),
    now,
    play: (id) => start(id, false),
    read: () => start(order[0], true),
    readable: order.length > 0,
    stop,
  }

  return (
    <PlayerContext value={player}>
      {children}
      {any ? <audio onEnded={ended} onError={() => now && fail()} onPause={outsidePause} onPlay={outsidePlay} preload="none" ref={audio} /> : null}
    </PlayerContext>
  )
}

/** The notice is announced, and brought into view whether the learner was at the top of the letter or far down it. */
function FailureNotice({ children }: { children: ReactNode }) {
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    notice.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' })
  }, [])
  return (
    <div ref={notice}>
      <Notice tone="danger">{children}</Notice>
    </div>
  )
}

/** "Read the letter", and "Stop" while it is read: one button, so that the keyboard focus stays. The notice of a failure is beside it. */
export function ReadLetterButton() {
  const t = useTranslations('ExamStudyAudio')
  const player = use(PlayerContext)
  if (!player) return null
  const reading = player.now?.reading === true
  return (
    <>
      {player.readable ? (
        <Button onClick={reading ? player.stop : player.read} variant="secondary">
          {reading ? <Square aria-hidden="true" className="ds-icon" /> : <Volume2 aria-hidden="true" className="ds-icon" />}
          {reading ? t('stop') : t('read')}
        </Button>
      ) : null}
      {/* Where the learner looks, also for a letter whose only recordings are A2 sentences. */}
      {player.failed ? <FailureNotice>{t('failed')}</FailureNotice> : null}
    </>
  )
}

export function SentenceAudioButton({ describedBy, id }: { describedBy?: string; id: string }) {
  const t = useTranslations('ExamStudyAudio')
  const player = use(PlayerContext)
  if (!player?.has(id)) return null
  // The sentence that plays has the button that stops it: a phone has no Escape key.
  const playing = player.now?.id === id
  return (
    <button aria-describedby={describedBy} aria-label={playing ? t('stop') : t('listen')} className="study-tr-btn study-audio-btn" data-playing={playing || undefined} onClick={() => (playing ? player.stop() : player.play(id))} type="button">
      {playing ? <Square aria-hidden="true" className="ds-icon" /> : <Volume2 aria-hidden="true" className="ds-icon" />}
    </button>
  )
}

/**
 * For the element that holds a sentence of the letter: marks it with `data-reading` (and `aria-current`) while the letter
 * is read and it is its turn, and brings it into view then: smoothly, or at once if the learner asks for reduced motion,
 * so that the sentence being read does not leave the screen.
 */
export function useReadingMark(id: string): { 'aria-current'?: 'true'; 'data-reading'?: true; ref: (element: HTMLElement | null) => void } {
  const player = use(PlayerContext)
  const reading = player?.now?.reading === true && player.now.id === id
  const element = useRef<HTMLElement | null>(null)
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node
  }, [])
  useEffect(() => {
    if (reading) element.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
  }, [reading])
  return { 'aria-current': reading ? 'true' : undefined, 'data-reading': reading || undefined, ref }
}

/** Stops what plays while `when` holds: for a part of the page that hides the letter's buttons (the study modes of #196). */
export function useStopPlayback(when: boolean) {
  const player = use(PlayerContext)
  const stop = player?.stop
  useEffect(() => {
    if (when) stop?.()
  }, [stop, when])
}
