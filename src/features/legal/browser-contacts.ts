import { modeCookie, textSizeCookie, themeCookie } from '@/features/design/preferences'
import { viewOldCookie } from '@/features/design/view-old'
import { SUPPORT_MODE_COOKIE } from '@/features/i18n/support-mode'
import { LEARNING_OPTIONS_COOKIE } from '@/features/learning-options/options'

/**
 * Every cookie the site sets, in the order of the privacy policy. `key` names its text. The tests
 * compare the list with the site's code, the installed Payload and what a browser has after a visit.
 */
export const siteCookies = [
  { days: 30, key: 'session', name: 'payload-token' },
  { days: 365, key: 'language', name: 'NEXT_LOCALE' },
  { days: 365, key: 'support', name: SUPPORT_MODE_COOKIE },
  { days: 365, key: 'options', name: LEARNING_OPTIONS_COOKIE },
  { days: 365, key: 'theme', name: themeCookie },
  { days: 365, key: 'mode', name: modeCookie },
  { days: 365, key: 'textSize', name: textSizeCookie },
  { days: 365, key: 'design', name: viewOldCookie },
  { days: 365, key: 'adminTheme', name: 'payload-theme' },
  { days: 365, key: 'adminLanguage', name: 'payload-lng' },
] as const

/**
 * Every other host a page makes the browser contact. `key` names its text. The tests compare the list
 * with the content security policy, which blocks all others.
 */
export const outsideHosts = [
  { key: 'wikimedia', name: 'upload.wikimedia.org' },
  { key: 'tatoeba', name: 'tatoeba.org' },
  { key: 'jsdelivr', name: 'cdn.jsdelivr.net' },
  { key: 'youtube', name: 'www.youtube.com' },
  { key: 'youtubePlayer', name: 'www.youtube-nocookie.com' },
] as const
