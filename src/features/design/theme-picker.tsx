'use client'

import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { SegmentedControl, VisuallyHidden } from '@/components/ds'
import { saveDesignChoice } from './actions'
import { applyDesign, preloadThemeFonts } from './apply-client'
import type { DesignPreferences } from './preferences'
import { modePreferences, textSizes, themes, type Theme } from './themes'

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
  const [, startTransition] = useTransition()

  async function choose(change: Partial<DesignPreferences>) {
    const next = { ...current, ...change }
    setCurrent(next)
    await applyDesign(next)
    startTransition(async () => {
      await saveDesignChoice(next)
      onSaved?.()
    })
  }

  return (
    <div className="ds-picker">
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
                <span className="ds-theme-swatch" data-mode={current.mode === 'dark' ? 'dark' : 'light'} data-theme={theme} aria-hidden="true">
                  <i /><i /><i />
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
