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
