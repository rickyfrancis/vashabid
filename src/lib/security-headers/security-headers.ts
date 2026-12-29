// Imported by `next.config.ts`, so no path aliases here.
import { examPath } from '../../features/exams/paths'
import { recordingHosts } from './recording-hosts'

/** A pattern for the address of a page of an exam, in every language; `path` may hold parts of a regular expression. */
function examPage(path: string): RegExp {
  return new RegExp(`^/(?:en|bn)${path}$`)
}

type Directives = Record<string, readonly string[]>

const write = (directives: Directives) =>
  Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')

/** The version-bound address of the editor Payload shows JSON fields in. The CDN holds every npm package, so no less. */
const jsonEditor = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs/'

/** What Payload's admin needs on top of the site's policy. The tests compare the first two with the installed Payload. */
const adminSources: Directives = {
  // The script that picks the light or dark theme before the first paint. It carries no nonce.
  'script-src': ["'sha256-eW4XVtkvWTCtmjlnNAPE5rZMcNdfXCcVtmT7b4zs/SM='", jsonEditor],
  'style-src': [jsonEditor],
  'font-src': ['data:'],
  // `blob:` shows an image before its upload.
  'img-src': ['blob:', 'data:'],
  'worker-src': ['blob:'],
}

/**
 * The pages where the learner records themself, by address, and what plays there: shadowing (#87) and the voice samples
 * (#133). Only they may ask for the microphone, for this site alone, and play what was recorded, which is a `blob:`
 * address within the page. The samples a learner has sent come from this site.
 *
 * The browser takes both policies from the page it *loads* and keeps them while `Link` moves on from there. So these pages
 * allow what every page plays too, and a link to a page on this list must be a plain `<a>` (`ShadowingLink`), or the microphone stays off. Who can't choose how they
 * arrive, such as after signing in, needs `useOwnPolicy`.
 */
const recordingPages: readonly { media: readonly string[]; page: RegExp }[] = [
  { media: [...recordingHosts, 'blob:'], page: /^\/(?:en|bn)\/shadowing$/ },
  { media: [...recordingHosts, "'self'", 'blob:'], page: examPage(examPath('dtz-b1', 'voice-samples')) },
  // An answer to a speaking task (#149): played back from this site until its transcript is confirmed.
  { media: [...recordingHosts, "'self'", 'blob:'], page: examPage(examPath('dtz-b1', 'practise', 'speaking', '\\d+', 'record')) },
  // The same alone in a mock exam (#151).
  { media: [...recordingHosts, "'self'", 'blob:'], page: examPage(examPath('dtz-b1', 'mock', '\\d+', 'speaking', '\\d+', 'record')) },
]

const recordingPage = (pathname: string) => recordingPages.find(({ page }) => page.test(pathname))

/**
 * The pages of listening practice and dictation (#146), and of a mock exam (#151): they play the site's own recordings, which they load whole into
 * a `blob:` address first, so that a slow connection never stops them half-way. No microphone. Like the recording pages,
 * a page that arrives by `Link` keeps the policy of the page it came from, so these pages load themselves again then
 * (`useOwnAudioPolicy`). A study letter (#197) is different in one way: its player streams a sentence from the address of
 * its sound, which `'self'` allows, and plays it as often as the learner likes, so it needs no `blob:`; it is on the list for
 * `'self'` (and shares the `blob:` that the others use). `how` is the strategy page beside it, which plays nothing.
 */
const listeningPage = examPage(
  `${examPath('dtz-b1')}/(?:practise/(?:listening/(?:attempt/)?\\d+|dictation(?:/\\d+)?|learning/writing/letters/[a-z0-9-]+)|mock/\\d+)`,
)

/** One answer sheet (#256): only here does the player of a YouTube test load YouTube's script and frame (#257). */
const sheetPage = examPage(examPath('dtz-b1', 'practise', 'sheets', '\\d+'))

/** Where a sheet is begun (#257): only here may the site ask where the learner is, to fill in the town. */
const sheetStartPage = examPage(examPath('dtz-b1', 'practise', 'sheets'))

/**
 * What YouTube's documented IFrame Player API loads: its loader, the player script that loader adds, and the frame, from
 * the host that sets no cookie before the video plays. Like the other policies, a page keeps them only if it was *loaded*
 * with them (`useOwnPolicy`).
 */
const videoPlayer = {
  frames: ['https://www.youtube-nocookie.com/embed/'],
  scripts: ['https://www.youtube.com/iframe_api', 'https://www.youtube.com/s/player/'],
}

/** Whether the page with this address may show a video of YouTube. */
export const showsVideoOn = (pathname: string): boolean => sheetPage.test(pathname)

/** Whether the page with this address may ask for the location. */
export const asksLocationOn = (pathname: string): boolean => sheetStartPage.test(pathname)

/** Whether the page with this address plays the site's own listening audio. */
export const playsOwnAudioOn = (pathname: string): boolean => listeningPage.test(pathname)

/** Whether the learner can record themself on the page with this address. */
export const recordsOn = (pathname: string): boolean => recordingPage(pathname) !== undefined

/**
 * The content security policy of the pages: the browser loads what is named here and nothing else.
 *
 * `nonce` is new for every request. Next.js finds it in the policy on the *request* and puts it on its own scripts.
 * In development React needs `eval` for its error messages.
 */
export function contentSecurityPolicy(
  area: 'admin' | 'site',
  { development, nonce, pathname = '' }: { development: boolean; nonce: string; pathname?: string },
): string {
  const video = area === 'site' && showsVideoOn(pathname) ? videoPlayer : null
  const policy: Directives = {
    'default-src': ["'none'"],
    'script-src': ["'self'", `'nonce-${nonce}'`, ...(video?.scripts ?? []), ...(development ? ["'unsafe-eval'"] : [])],
    ...(video ? { 'frame-src': video.frames } : {}),
    // Style attributes (progress bars, the image component) can't carry a nonce.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'"],
    'font-src': ["'self'"],
    // The installable app (#169): the manifest, and the service worker, which is a file of this site.
    'manifest-src': ["'self'"],
    'worker-src': ["'self'"],
    'media-src': (area === 'site' && (recordingPage(pathname)?.media ?? (playsOwnAudioOn(pathname) ? [...recordingHosts, "'self'", 'blob:'] : null))) || recordingHosts,
    'connect-src': ["'self'"],
    'form-action': ["'self'"],
    'base-uri': ["'none'"],
    'frame-ancestors': ["'none'"],
  }
  if (area === 'site') return write(policy)

  const added = Object.entries(adminSources).map(([name, sources]) => [name, [...(policy[name] ?? []), ...sources]])
  return write({ ...policy, ...Object.fromEntries(added) })
}

/**
 * The camera is off everywhere, the location on all pages but the one that begins a sheet (#257), and the microphone on
 * all pages but `recordingPages`.
 */
export function permissionsPolicy(pathname: string): string {
  const own = (allowed: boolean) => (allowed ? '(self)' : '()')
  return `camera=(), geolocation=${own(asksLocationOn(pathname))}, microphone=${own(recordsOn(pathname))}`
}

/**
 * The policy of everything that is no page: data, files, redirects. `next.config.ts` puts it on every response and
 * `proxy.ts` replaces it on pages, so a page the proxy misses is closed, not open. The browser's own view of an image
 * uses inline styles.
 */
const closedPolicy = write({
  'default-src': ["'none'"],
  'style-src': ["'unsafe-inline'"],
  'form-action': ["'none'"],
  'base-uri': ["'none'"],
  'frame-ancestors': ["'none'"],
})

/** The headers of every response, the same for all; `next.config.ts` sends them. */
export const commonHeaders: { key: string; value: string }[] = [
  { key: 'Content-Security-Policy', value: closedPolicy },
  { key: 'Permissions-Policy', value: permissionsPolicy('') },
  // The address within the site, only the origin for other sites, nothing on the way from HTTPS to HTTP.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Says what `frame-ancestors` says, also where Next.js or Payload sends a policy of its own (the image optimizer).
  { key: 'X-Frame-Options', value: 'DENY' },
]

/**
 * The browser uses nothing but HTTPS for this host name for a year. Not for subdomains, and not on the browsers'
 * built-in list: other sites share the parent domains. `isHttpsOnly` says who gets it.
 */
export const httpsOnlyHeader = { key: 'Strict-Transport-Security', value: 'max-age=31536000' }

/** Tells search engines to list neither the page nor what it links to. */
export const noIndexHeader = { key: 'X-Robots-Tag', value: 'noindex, nofollow' }

/** For a page whose address holds a secret: no other address, search engine or cache learns it. `proxy.ts` sends them. */
export const tokenPageHeaders: { key: string; value: string }[] = [
  { key: 'Cache-Control', value: 'private, no-store' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  noIndexHeader,
]
