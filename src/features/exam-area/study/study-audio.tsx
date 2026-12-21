'use client'

import { Square, Volume2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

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

  const read = inReadingOrder(letter)
  const spoken = new Set([...read, ...letter.sections.flatMap(({ a2 }) => a2)].filter((sentence) => sentence.audio).map(({ id }) => id))
  const order = read.map(({ id }) => id).filter((id) => spoken.has(id))
  const any = spoken.size > 0

  const stop = useCallback(() => {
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
    setFailed(false)
    setNow({ id, reading })
    element.src = `/${locale}/exam/practise/writing/study/${letter.key}/audio/${id}`
    element.play()?.catch((error: unknown) => {
      // Another sentence was asked for before this one began.
      if ((error as Error).name !== 'AbortError') fail()
    })
  }

  const ended = () => {
    const next = now?.reading ? order[order.indexOf(now.id) + 1] : undefined
    if (next) start(next, true)
    else setNow(null)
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
    if (any && navigator.onLine && loaded && !playsOwnAudioOn(new URL(loaded.name).pathname)) window.location.reload()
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
      {any ? <audio onEnded={ended} onError={() => now && fail()} preload="none" ref={audio} /> : null}
      {failed ? (
        <Notice tone="danger">{t('failed')}</Notice>
      ) : null}
    </PlayerContext>
  )
}

/** "Read the letter", and "Stop" while it is read: one button, so that the keyboard focus stays. */
export function ReadLetterButton() {
  const t = useTranslations('ExamStudyAudio')
  const player = use(PlayerContext)
  if (!player?.readable) return null
  const reading = player.now?.reading === true
  return (
    <Button onClick={reading ? player.stop : player.read} variant="secondary">
      {reading ? <Square aria-hidden="true" className="ds-icon" /> : <Volume2 aria-hidden="true" className="ds-icon" />}
      {reading ? t('stop') : t('read')}
    </Button>
  )
}

export function SentenceAudioButton({ describedBy, id }: { describedBy?: string; id: string }) {
  const t = useTranslations('ExamStudyAudio')
  const player = use(PlayerContext)
  if (!player?.has(id)) return null
  return (
    <button aria-describedby={describedBy} aria-label={t('listen')} className="study-tr-btn study-audio-btn" data-playing={player.now?.id === id || undefined} onClick={() => player.play(id)} type="button">
      <Volume2 aria-hidden="true" className="ds-icon" />
    </button>
  )
}

/**
 * For the element that holds a sentence: marks it with `data-reading` while the letter is read and it is its turn, and
 * brings it into view then, unless the learner asks for reduced motion.
 */
export function useReadingMark(id: string): { 'data-reading'?: true; ref: (element: HTMLElement | null) => void } {
  const player = use(PlayerContext)
  const reading = player?.now?.reading === true && player.now.id === id
  const element = useRef<HTMLElement | null>(null)
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node
  }, [])
  useEffect(() => {
    if (reading && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) element.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [reading])
  return { 'data-reading': reading || undefined, ref }
}
