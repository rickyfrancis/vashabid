/**
 * Where a test from outside the site comes from (#256), pure: a link or a book's name, as the learner enters it. A test
 * is only ever linked: nothing of it is copied (ADR 0014). The address as entered is never fetched; for a video, its id
 * alone is used to ask YouTube for the title and to play it (#257).
 */
export const sourceKinds = ['youtube', 'link', 'book'] as const
export type SourceKind = (typeof sourceKinds)[number]

export interface TestSource {
  /** The link as written, with `https://` where it had none; a book's name. */
  address: string
  /** By this two entries are the same test, whatever way they are written. */
  sameAs: string
  source: SourceKind
  /** A YouTube video's id. */
  videoId: null | string
}

/** More than any link the site can do something with, and less than a database index takes. */
export const MAX_ADDRESS_LENGTH = 1000

const youtubeHosts = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'www.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'])
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/
export const isVideoId = (value: unknown): value is string => typeof value === 'string' && videoIdPattern.test(value)
/** What is written without `https://` but is meant as a link. */
const bareLink = /^(?:www\.|(?:m\.|music\.)?youtube\.com\/|youtube-nocookie\.com\/|youtu\.be\/)\S+$/i
const otherScheme = /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:javascript|data|vbscript|file|blob|mailto):)/i

/** The video an address of YouTube shows; null for any other page of it, or any other site. */
function videoOf({ hostname, pathname, searchParams }: URL): null | string {
  let id: null | string | undefined = null
  if (hostname === 'youtu.be') id = pathname.split('/')[1]
  else if (youtubeHosts.has(hostname)) {
    const [, first, second] = pathname.split('/')
    id = first === 'watch' ? searchParams.get('v') : ['shorts', 'live', 'embed', 'v'].includes(first) ? second : null
  }
  return isVideoId(id) ? id : null
}

/** Parameters that only say where a visitor came from. */
const tracking = /^(?:utm_\w+|fbclid|gclid|si)$/

/** A page, written one way: without the scheme, `www.`, a closing slash and what only tracks the visitor. */
function samePage({ hash, host, pathname, searchParams }: URL): string {
  const query = [...searchParams].filter(([key]) => !tracking.test(key)).sort(([a], [b]) => a.localeCompare(b))
  return `link:${host.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${query.length > 0 ? `?${new URLSearchParams(query)}` : ''}${hash}`
}

/** A book's name or a test's, written one way. */
const sameWords = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

function linkOf(entry: string): null | TestSource {
  let url: URL
  try {
    url = new URL(entry)
  } catch {
    return null
  }
  // A name and a password before the host hide which host it is.
  if (url.username || url.password || url.href.length > MAX_ADDRESS_LENGTH) return null
  const videoId = videoOf(url)
  return { address: url.href, sameAs: videoId ? `youtube:${videoId}` : samePage(url), source: videoId ? 'youtube' : 'link', videoId }
}

/**
 * What a learner entered: an `http(s)` link, or a book's name. Null for nothing, for an address of another kind, and for
 * what is too long. `name` is the test's: a book has many tests, so it names one only with it.
 */
export function sourceOf(entry: string, name = ''): null | TestSource {
  const text = entry.trim()
  if (text === '' || text.length > MAX_ADDRESS_LENGTH) return null
  if (/^https?:\/\//i.test(text)) return linkOf(text)
  if (bareLink.test(text)) return linkOf(`https://${text}`)
  if (otherScheme.test(text)) return null
  return { address: text, sameAs: `book:${JSON.stringify([sameWords(text), sameWords(name)])}`, source: 'book', videoId: null }
}
