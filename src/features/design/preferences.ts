import {
  defaultModePreference,
  defaultTextSize,
  defaultTheme,
  isModePreference,
  isTextSize,
  isTheme,
  type ModePreference,
  type TextSize,
  type Theme,
  type ThemeMode,
} from './themes'

export type DesignPreferences = { theme: Theme; mode: ModePreference; textSize: TextSize }

/** What an account has stored; a field nobody chose yet is null. */
export type StoredDesignPreferences = { theme: Theme | null; mode: ModePreference | null; textSize: TextSize | null }

export const themeCookie = 'vb-theme'
export const modeCookie = 'vb-mode'
export const textSizeCookie = 'vb-text'
const oneYear = 31_536_000

export function parseDesignPreferences(get: (name: string) => string | undefined): DesignPreferences {
  const theme = get(themeCookie)
  const mode = get(modeCookie)
  const textSize = get(textSizeCookie)
  return {
    theme: isTheme(theme) ? theme : defaultTheme,
    mode: isModePreference(mode) ? mode : defaultModePreference,
    textSize: isTextSize(textSize) ? textSize : defaultTextSize,
  }
}

/**
 * A visitor's look is the cookie's. A signed-in account's is the account's: a field it has not set is the default, never
 * the cookie, which on a shared browser may be the previous person's.
 */
export function resolveDesignPreferences(
  fromCookie: DesignPreferences,
  account: StoredDesignPreferences | null,
): DesignPreferences {
  if (!account) return fromCookie
  return {
    theme: account.theme ?? defaultTheme,
    mode: account.mode ?? defaultModePreference,
    textSize: account.textSize ?? defaultTextSize,
  }
}

/** Whether the cookies of a signed-in account's browser have to be rewritten to the account's look. */
export function cookiesDiffer(fromCookie: DesignPreferences, resolved: DesignPreferences, signedIn: boolean): boolean {
  return signedIn && (fromCookie.theme !== resolved.theme || fromCookie.mode !== resolved.mode || fromCookie.textSize !== resolved.textSize)
}

export function designCookies(preferences: DesignPreferences) {
  return [
    { name: themeCookie, value: preferences.theme, maxAge: oneYear },
    { name: modeCookie, value: preferences.mode, maxAge: oneYear },
    { name: textSizeCookie, value: preferences.textSize, maxAge: oneYear },
  ]
}

/**
 * The two theme flags have one source of truth: this map. The token file mirrors it (a test keeps both equal) and
 * components read the `data-title-style` and `data-dialog-style` attributes the layout sets from it.
 */
export const themeFlags: Record<Theme, { titleStyle: 'large' | 'bar'; dialogStyle: 'card' | 'alert' }> = {
  coded: { titleStyle: 'bar', dialogStyle: 'card' },
  quiet: { titleStyle: 'large', dialogStyle: 'card' },
  'quiet-blue': { titleStyle: 'large', dialogStyle: 'card' },
  native: { titleStyle: 'large', dialogStyle: 'alert' },
}

const themeBar: Record<Theme, Record<ThemeMode, string>> = {
  coded: { light: '#F3F4F6', dark: '#0D0F13' },
  quiet: { light: '#F7F5F0', dark: '#1B1A18' },
  'quiet-blue': { light: '#F7F5F0', dark: '#111821' },
  native: { light: '#EFF0F3', dark: '#000000' },
}

/** The colour of `meta[name=theme-color]`: the browser bar and the installed app's status bar. */
export function themeBarColour(theme: Theme, mode: ThemeMode): string {
  return themeBar[theme][mode]
}
