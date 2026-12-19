import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrastRatio, readPalette } from './palette'
import { themeModes, themes } from './themes'

const css = readFileSync('src/styles/design-tokens.css', 'utf8')

/** Text pairs need 4.5:1, parts of controls and focus rings 3:1 (WCAG 2.2 AA). */
const TEXT = 4.5
const NON_TEXT = 3
const pairs: Array<[string, string, number]> = [
  ['fg', 'canvas', TEXT],
  ['fg', 'ds-surface', TEXT],
  ['fg', 'raised', TEXT],
  ['fg', 'sunken', TEXT],
  ['fg-muted', 'canvas', TEXT],
  ['fg-muted', 'ds-surface', TEXT],
  ['fg-muted', 'raised', TEXT],
  ['fg-subtle', 'ds-surface', TEXT],
  ['link', 'ds-surface', TEXT],
  ['on-primary', 'primary', TEXT],
  ['on-primary', 'primary-hover', TEXT],
  ['on-primary', 'primary-pressed', TEXT],
  ['on-primary-soft', 'primary-soft', TEXT],
  ['border-control', 'ds-surface', NON_TEXT],
  ['border-control', 'sunken', NON_TEXT],
  ['ds-focus', 'canvas', NON_TEXT],
  ['ds-focus', 'ds-surface', NON_TEXT],
  ['ds-success', 'ds-surface', TEXT],
  ['danger', 'ds-surface', TEXT],
  ['ds-warning', 'ds-surface', TEXT],
  ['on-success', 'success-solid', TEXT],
  ['on-danger', 'danger-solid', TEXT],
  ['on-highlight', 'highlight', TEXT],
  ['on-area', 'area-lesen', TEXT],
  ['on-area', 'area-hoeren', TEXT],
  ['on-area', 'area-schreiben', TEXT],
  ['on-area', 'area-sprechen', TEXT],
  ['on-area', 'area-lid', TEXT],
  ['area-lesen', 'ds-surface', TEXT],
  ['area-hoeren', 'ds-surface', TEXT],
  ['area-schreiben', 'ds-surface', TEXT],
  ['area-sprechen', 'ds-surface', TEXT],
  ['area-lid', 'ds-surface', TEXT],
]

describe('the token file', () => {
  it('has eight palettes: four themes in light and dark', () => {
    expect(themes).toHaveLength(4)
    expect(themeModes).toEqual(['light', 'dark'])
  })

  for (const theme of themes) {
    for (const mode of themeModes) {
      describe(`${theme} · ${mode}`, () => {
        const palette = readPalette(css, theme, mode)
        for (const [fg, bg, min] of pairs) {
          it(`${fg} on ${bg} is at least ${min}:1`, () => {
            const a = palette.color(fg)
            const b = palette.color(bg)
            expect(contrastRatio(a, b), `${fg} ${a} on ${bg} ${b}`).toBeGreaterThanOrEqual(min)
          })
        }
      })
    }
  }
})

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for the same colour', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5)
  })
})
