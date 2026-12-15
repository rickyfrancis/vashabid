/** The longest keyword and scene of a learner's own memory hook, in characters. */
export const MAX_KEYWORD_LENGTH = 80
export const MAX_SCENE_LENGTH = 500

/**
 * A keyword or scene as it is stored: trimmed plain text, its line breaks as
 * one character each (a browser form sends two), so the limits count what the
 * learner typed. Null when nothing is left.
 */
export function hookText(value: unknown): null | string {
  if (typeof value !== 'string') return null
  return value.replace(/\r\n?/g, '\n').trim() || null
}
