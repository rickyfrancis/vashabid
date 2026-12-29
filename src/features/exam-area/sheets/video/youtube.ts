/**
 * YouTube's documented IFrame Player API (#257), as far as the sheet uses it. Nothing here is loaded before a learner
 * taps play; the security headers allow these addresses on the sheet's page alone.
 */
const LOADER = 'https://www.youtube.com/iframe_api'

/** The host of the frame: it sets no cookie before the video plays. */
export const PLAYER_HOST = 'https://www.youtube-nocookie.com'

export interface Player {
  destroy(): void
  getCurrentTime(): number
  /** -1 not started, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  getPlayerState(): number
  playVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
}

export interface PlayerOptions {
  events?: { onError?: (event: { data: number; target: Player }) => void; onReady?: (event: { target: Player }) => void }
  height?: string
  host?: string
  playerVars?: Record<string, number | string>
  videoId?: string
  width?: string
}

export interface YouTubeApi {
  Player: new (target: HTMLElement, options: PlayerOptions) => Player
}

declare global {
  interface Window {
    onYouTubeIframeAPIReady?: () => void
    YT?: Partial<YouTubeApi>
  }
}

/** Why a video can't play here: its owner does not allow it, it is gone, or anything else. */
export type VideoProblem = 'cantPlay' | 'gone' | 'notAllowed' | 'offline'

/** The player's error codes; 153 is a request without a referrer, which our headers send. */
export const problemOf = (code: number): VideoProblem => (code === 100 ? 'gone' : code === 101 || code === 150 ? 'notAllowed' : 'cantPlay')

let loading: null | Promise<YouTubeApi> = null

/** Takes out what a load has left, so that the next one asks anew. */
export function forgetApi(): void {
  loading = null
  for (const script of document.querySelectorAll(`script[src="${LOADER}"], #www-widgetapi-script`)) script.remove()
  delete window.YT
}

/** The API, loaded once. Rejects where its loader can't be fetched. */
export function youTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT as YouTubeApi)
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = LOADER
    script.onerror = () => {
      forgetApi()
      reject(new Error('YouTube’s player could not be loaded.'))
    }
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi)
    document.head.append(script)
  })
  return loading.finally(() => (loading = null))
}
