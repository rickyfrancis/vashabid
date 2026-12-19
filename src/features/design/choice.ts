import type { DesignPreferences } from './preferences'
import { isModePreference, isTextSize, isTheme } from './themes'

/** The current choice with what the learner changed; anything that is not on offer is ignored. */
export function applyDesignChoice(current: DesignPreferences, change: Partial<Record<keyof DesignPreferences, unknown>>): DesignPreferences {
  return {
    theme: isTheme(change.theme) ? change.theme : current.theme,
    mode: isModePreference(change.mode) ? change.mode : current.mode,
    textSize: isTextSize(change.textSize) ? change.textSize : current.textSize,
  }
}

/** The new look and just the fields that differ from the current one: those alone are written. */
export function designChange(
  current: DesignPreferences,
  change: Partial<Record<keyof DesignPreferences, unknown>>,
): { changed: Partial<DesignPreferences>; next: DesignPreferences } {
  const next = applyDesignChoice(current, change)
  const changed: Partial<DesignPreferences> = {}
  if (next.theme !== current.theme) changed.theme = next.theme
  if (next.mode !== current.mode) changed.mode = next.mode
  if (next.textSize !== current.textSize) changed.textSize = next.textSize
  return { changed, next }
}
