const COMMONS_FILES = /^\/wikipedia\/commons\/(?:(transcoded)\/)?([0-9a-f])\/(\2[0-9a-f])\/([^/]+)(?:\/([^/]+))?$/

/**
 * The Wikimedia Commons file page of a recording (#54), which holds its
 * author and license: worked out from the recording link, the original file
 * (`/commons/5/53/De-der.ogg`) or a copy made from it
 * (`/commons/transcoded/5/53/De-der.ogg/De-der.ogg.mp3`). Null for a link of
 * any other shape: no page rather than a wrong one.
 */
export function commonsFilePage(recordingUrl: null | string): null | string {
  if (!recordingUrl) return null
  try {
    const url = new URL(recordingUrl)
    if (url.hostname !== 'upload.wikimedia.org') return null
    const [, transcoded, , , encodedFile, encodedCopy] = COMMONS_FILES.exec(url.pathname) ?? []
    if (!encodedFile) return null
    const file = decodeURIComponent(encodedFile)
    const copy = encodedCopy === undefined ? null : decodeURIComponent(encodedCopy)
    // Only a transcoded link has a copy, named after the file: De-der.ogg.mp3.
    if (transcoded ? !copy?.startsWith(`${file}.`) : copy !== null) return null
    return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`
  } catch {
    // Not a link, or a name that does not decode.
    return null
  }
}
