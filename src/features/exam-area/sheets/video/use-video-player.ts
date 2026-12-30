import { useEffect, useRef, useState, type RefObject } from 'react'

import { forgetApi, PLAYER_HOST, problemOf, youTubeApi, type Player, type VideoProblem } from './youtube'

/** After this long without a player that is ready, YouTube counts as not reached. */
const WAIT_MS = 15_000
/** The states in which the video stands at a moment that says something: playing, paused, buffering. */
const running = [1, 2, 3]

export interface VideoPlayer {
  /** The element the player goes into. React keeps out of it. */
  box: RefObject<HTMLDivElement | null>
  /** Seconds into the video now; null while no video is running. */
  moment: () => null | number
  /** Loads the player on the first tap, or tries anew. */
  play: () => void
  playFrom: (seconds: number) => void
  problem: null | VideoProblem
  stage: 'failed' | 'idle' | 'loading' | 'ready'
}

/**
 * The player of a sheet's video (#257). Nothing is asked of YouTube before `play` or `playFrom`. It is made once and
 * stays: nothing that is done on the sheet moves, pauses or reloads it.
 */
export function useVideoPlayer(videoId: null | string): VideoPlayer {
  const [stage, setStage] = useState<VideoPlayer['stage']>('idle')
  const [problem, setProblem] = useState<null | VideoProblem>(null)
  const box = useRef<HTMLDivElement>(null)
  const player = useRef<null | Player>(null)
  const isReady = useRef(false)
  /** Where to begin, asked for before the player was ready. */
  const from = useRef<null | number>(null)
  /** The latest moment the video is known to have stood at: where another try goes on. */
  const last = useRef<null | number>(null)
  /** Counts the loads: what an earlier one still says is not heard. */
  const load = useRef(0)
  const isLoading = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function remove() {
    load.current += 1
    clearTimeout(timer.current)
    isLoading.current = false
    isReady.current = false
    try {
      player.current?.destroy()
    } catch {}
    player.current = null
    box.current?.replaceChildren()
  }

  function fail(why: VideoProblem) {
    try {
      // A player that has failed may say 0: then what was known before stands.
      const at = isReady.current && player.current ? Math.floor(player.current.getCurrentTime()) : 0
      if (at > 0) last.current = at
    } catch {}
    remove()
    setProblem(why)
    setStage('failed')
  }

  async function begin() {
    if (!videoId || isLoading.current || player.current) return
    const mine = ++load.current
    isLoading.current = true
    setStage('loading')
    setProblem(null)
    timer.current = setTimeout(() => {
      if (mine !== load.current) return
      forgetApi()
      fail('offline')
    }, WAIT_MS)
    const api = await youTubeApi().catch(() => null)
    if (mine !== load.current || !box.current) return
    if (!api) return fail('offline')
    const target = document.createElement('div')
    box.current.replaceChildren(target)
    player.current = new api.Player(target, {
      events: {
        onError: ({ data }) => {
          if (mine === load.current) fail(problemOf(data))
        },
        onReady: ({ target: ready }) => {
          if (mine !== load.current) return
          clearTimeout(timer.current)
          isLoading.current = false
          isReady.current = true
          setStage('ready')
          if (from.current !== null) ready.seekTo(from.current, true)
          from.current = null
          ready.playVideo()
        },
      },
      height: '100%',
      host: PLAYER_HOST,
      // `start`: where the phone lets only a tap on the video itself play it, it begins there too.
      playerVars: { enablejsapi: 1, origin: window.location.origin, playsinline: 1, rel: 0, ...(from.current === null ? {} : { start: from.current }) },
      videoId,
      width: '100%',
    })
  }

  const leave = useRef(remove)
  useEffect(() => {
    const last = leave.current
    return () => last()
  }, [])

  return {
    box,
    moment() {
      try {
        if (!isReady.current || !player.current || !running.includes(player.current.getPlayerState())) return null
        last.current = Math.floor(player.current.getCurrentTime())
        return last.current
      } catch {
        return null
      }
    },
    play() {
      from.current ??= last.current
      void begin()
    },
    playFrom(seconds) {
      last.current = seconds
      // In view already where it stays at the top; where it is not, the page goes to it.
      const shown = box.current?.getBoundingClientRect()
      const isStill = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (shown && (shown.top < 0 || shown.bottom > window.innerHeight)) box.current?.scrollIntoView({ behavior: isStill ? 'auto' : 'smooth', block: 'nearest' })
      if (isReady.current && player.current) {
        player.current.seekTo(seconds, true)
        player.current.playVideo()
        return
      }
      from.current = seconds
      void begin()
    },
    problem,
    stage,
  }
}
