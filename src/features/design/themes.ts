export const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
export type Theme = (typeof themes)[number]
export const themeModes = ['light', 'dark'] as const
export type ThemeMode = (typeof themeModes)[number]
