import { cleanText } from './text'

/** A link learners open or play: trimmed, https only; null for anything else. */
export function httpsLink(value: null | string | undefined): null | string {
  const text = cleanText(value)
  if (!text) return null
  try {
    return new URL(text).protocol === 'https:' ? text : null
  } catch {
    return null
  }
}
