import { maxLengths } from '../input'
import { isVideoId } from '../source'

/** YouTube's public address for what a video is called (oEmbed). The video is named in it, and nothing else. */
const OEMBED = 'https://www.youtube.com/oembed?format=json&url='
const WAIT_MS = 4000
const MAX_BYTES = 16 * 1024

/** An answer's text, or null where it is longer than `MAX_BYTES`: then it is read no further. */
async function shortText(response: Response): Promise<null | string> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  for (let length = 0; ; ) {
    const { done, value } = await reader.read()
    if (done) return new TextDecoder().decode(Buffer.concat(chunks))
    length += value.byteLength
    if (length > MAX_BYTES) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
}

/**
 * One line of plain text, as long as a test's name may be, with no character cut in two. Invisible characters go without
 * leaving a gap, but not the two joiners, which Bangla and other scripts need to write a letter.
 */
function asName(title: string): string {
  const line = title.replace(/(?![\u200c\u200d])\p{Cf}/gu, '').replace(/[\p{Cc}\s]+/gu, ' ').trim()
  let name = ''
  for (const character of line) {
    if (name.length + character.length > maxLengths.name) break
    name += character
  }
  return name.trim()
}

/**
 * What a video is called on YouTube, to suggest as the name of the test (#257). Null where there is no answer: then the
 * learner types it. The request is the server's, with nothing of the learner in it.
 */
export async function videoTitle(videoId: unknown, ask: typeof fetch = fetch): Promise<null | string> {
  if (!isVideoId(videoId)) return null
  const giveUp = new AbortController()
  const timer = setTimeout(() => giveUp.abort(), WAIT_MS)
  try {
    const response = await ask(OEMBED + encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`), {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: giveUp.signal,
    })
    if (!response.ok) return null
    const text = await shortText(response)
    if (text === null) return null
    const { title } = JSON.parse(text) as { title?: unknown }
    return typeof title === 'string' ? asName(title) || null : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
