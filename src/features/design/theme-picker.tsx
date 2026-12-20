'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { Notice, SegmentedControl, VisuallyHidden } from '@/components/ds'
import { saveDesignChoice } from './actions'
import { applyDesign, preloadThemeFonts } from './apply-client'
import type { DesignPreferences } from './preferences'
import { modePreferences, textSizes, themeModes, themes, type Theme } from './themes'

const themeKey: Record<Theme, 'coded' | 'quiet' | 'quietBlue' | 'native'> = {
  coded: 'coded',
  quiet: 'quiet',
  'quiet-blue': 'quietBlue',
  native: 'native',
}

/**
 * Theme, light or dark, and the size of German text. A choice shows at once (only attributes change, so focus and
 * scroll stay) and is stored in the cookies and on the account in the background.
 */
export function ThemePicker({ initial, onSaved }: { initial: DesignPreferences; onSaved?: () => void }) {
  const t = useTranslations('Design')
  const [current, setCurrent] = useState(initial)
  const [failed, setFailed] = useState(false)
  // The look as the last choice made it: a choice builds on this, not on what the screen last drew.
  const latest = useRef(initial)

  async function choose(change: Partial<DesignPreferences>) {
    const next = { ...latest.current, ...change }
    latest.current = next
    setCurrent(next)
    setFailed(false)
    // Overtaken by a later choice: that one carries every change, so this one stores nothing.
    if (!(await applyDesign(next))) return
    try {
      await saveDesignChoice(next)
      onSaved?.()
    } catch {
      // What is applied stays; the person is told it will not follow them to another browser.
      setFailed(true)
    }
  }

  return (
    <div className="ds-picker">
      {failed ? <Notice tone="danger">{t('saveFailed')}</Notice> : null}
      <fieldset className="ds-picker-group">
        <legend className="ds-t-section">{t('themeLabel')}</legend>
        <div className="ds-theme-cards">
          {themes.map((theme) => (
            <label
              className="ds-theme-card"
              key={theme}
              onFocus={() => preloadThemeFonts(theme)}
              onPointerEnter={() => preloadThemeFonts(theme)}
            >
              <input
                checked={current.theme === theme}
                name="design-theme"
                onChange={() => void choose({ theme })}
                type="radio"
                value={theme}
              />
              <span className="ds-theme-card-body">
                {/* A live preview in the theme's own tokens: its light half and its dark half. */}
                <span aria-hidden="true" className="ds-theme-halves">
                  {themeModes.map((mode) => (
                    <span className="ds-theme-swatch" data-mode={mode} data-theme={theme} key={mode}>
                      <i /><i /><i />
                    </span>
                  ))}
                </span>
                <span className="ds-row-title">{t(`themeNames.${themeKey[theme]}`)}</span>
                <span className="ds-t-meta">{t(`themeDescriptions.${themeKey[theme]}`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <SegmentedControl
        label={t('modeLabel')}
        name="design-mode"
        onValueChange={(mode) => void choose({ mode: mode as DesignPreferences['mode'] })}
        options={modePreferences.map((mode) => ({ value: mode, label: t(`modes.${mode}`) }))}
        value={current.mode}
      />
      <SegmentedControl
        label={t('textSizeLabel')}
        name="design-text-size"
        onValueChange={(textSize) => void choose({ textSize: textSize as DesignPreferences['textSize'] })}
        options={textSizes.map((size) => ({
          value: size,
          label: (
            <>
              <span aria-hidden="true">{t(`textSizeShort.${size}`)}</span>
              <VisuallyHidden>{t(`textSizes.${size}`)}</VisuallyHidden>
            </>
          ),
        }))}
        value={current.textSize}
      />
    </div>
  )
}
