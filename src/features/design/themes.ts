export const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
export type Theme = (typeof themes)[number]

/** What a learner picks: a fixed mode or "System", which follows the device. */
export const modePreferences = ['system', 'light', 'dark'] as const
export type ModePreference = (typeof modePreferences)[number]

/** The two modes a page is actually painted in. */
export const themeModes = ['light', 'dark'] as const
export type ThemeMode = (typeof themeModes)[number]

/** The text size of German text: A−, A, A+, A++. */
export const textSizes = ['small', 'normal', 'large', 'larger'] as const
export type TextSize = (typeof textSizes)[number]

export const defaultTheme: Theme = 'coded'
export const defaultModePreference: ModePreference = 'system'
export const defaultTextSize: TextSize = 'normal'

export function isTheme(value: unknown): value is Theme {
  return themes.includes(value as Theme)
}
export function isModePreference(value: unknown): value is ModePreference {
  return modePreferences.includes(value as ModePreference)
}
export function isTextSize(value: unknown): value is TextSize {
  return textSizes.includes(value as TextSize)
}
