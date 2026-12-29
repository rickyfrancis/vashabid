import type { Page } from '@playwright/test'

/**
 * Stands in for YouTube in the browser (#257): the loader of the IFrame Player API and the player's frame are answered
 * here, under their real addresses, so that the security policy of the page judges them and nothing leaves the computer.
 * What a video does follows from how its invented id starts: `deny` is not allowed to play here (150), `gone` is removed
 * (100), any other plays.
 */
const loader = `
  window.__calls = []
  window.YT = { Player: class {
    constructor(target, options) {
      const frame = document.createElement('iframe')
      frame.title = 'Stand-in player'
      frame.src = options.host + '/embed/' + options.videoId
      frame.style.cssText = 'width:100%;height:100%;border:0'
      target.replaceWith(frame)
      this.frame = frame
      this.state = -1
      this.time = 0
      window.__player = this
      window.__calls.push('new ' + options.videoId)
      const error = options.videoId.startsWith('deny') ? 150 : options.videoId.startsWith('gone') ? 100 : null
      frame.addEventListener('load', () => error ? options.events.onError({ data: error, target: this }) : options.events.onReady({ target: this }))
    }
    playVideo() { this.state = 1; window.__calls.push('play') }
    seekTo(seconds) { this.time = seconds; window.__calls.push('seek ' + seconds) }
    getCurrentTime() { return this.time }
    getPlayerState() { return this.state }
    destroy() { this.frame.remove() }
  } }
  window.onYouTubeIframeAPIReady()
`

/** Answers for YouTube on this page. Returns every request the page has made to YouTube. `isOffline`: none get through. */
export async function standInForYouTube(page: Page, { isOffline = false } = {}): Promise<string[]> {
  const asked: string[] = []
  await page.route(/^https:\/\/[^/]*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//, (route) => {
    const { hostname, pathname } = new URL(route.request().url())
    asked.push(route.request().url())
    if (isOffline) return route.abort('internetdisconnected')
    if (hostname === 'www.youtube.com' && pathname === '/iframe_api') return route.fulfill({ body: loader, contentType: 'text/javascript' })
    if (hostname === 'www.youtube-nocookie.com' && pathname.startsWith('/embed/')) {
      return route.fulfill({ body: '<!doctype html><html lang="de"><title>Stand-in player</title><body style="background:#123;color:#fff"><main><h1>Video</h1></main></body></html>', contentType: 'text/html' })
    }
    return route.abort()
  })
  return asked
}
