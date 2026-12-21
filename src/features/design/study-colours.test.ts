import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { contrastRatio, readPalette } from './palette'
import { themeModes, themes } from './themes'

const css = readFileSync('src/styles/design-tokens.css', 'utf8')
/** Opening, point 1 to 4, closing. */
const sections = [1, 2, 3, 4, 5, 6]

/** How different two colours look: their distance in CIELAB (CIE76). */
function distance(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047)
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl)
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883)
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  return Math.hypot(...lab(a).map((value, index) => value - lab(b)[index]))
}

describe('the six section colours of a study letter (#205)', () => {
  for (const theme of themes) {
    for (const mode of themeModes) {
      describe(`${theme} · ${mode}`, () => {
        const palette = readPalette(css, theme, mode)
        const atLeast = (fg: string, bg: string, min: number) =>
          expect(contrastRatio(palette.color(fg), palette.color(bg)), `${fg} ${palette.color(fg)} on ${bg} ${palette.color(bg)}`).toBeGreaterThanOrEqual(min)

        it.each(sections)('colour %i shows as an edge on the page, the card and its tint', (n) => {
          atLeast(`study-${n}`, 'canvas', 3)
          atLeast(`study-${n}`, 'ds-surface', 3)
          atLeast(`study-${n}`, `study-${n}-soft`, 3)
        })

        // The number in a filled mark is written in the card colour.
        it.each(sections)('colour %i carries the number written on it', (n) => atLeast('ds-surface', `study-${n}`, 4.5))

        it.each(sections)('text, icons and focus stay readable on tint %i', (n) => {
          atLeast('fg', `study-${n}-soft`, 4.5)
          atLeast('fg-muted', `study-${n}-soft`, 4.5)
          atLeast('primary', `study-${n}-soft`, 3)
          // A quiet button ("Take back") writes in the accent colour, or in the text colour (Coded).
          atLeast('accent', `study-${n}-soft`, 4.5)
          atLeast('ds-focus', `study-${n}-soft`, 3)
        })

        // A highlighted point lies on the highlighter, over its tint.
        it('keeps the bar and the icons of a highlighted point visible', () => atLeast('primary', 'highlight', 3))

        // A block is seen by its tint first: two tints that look alike make two sections look alike.
        it('has six tints that are told apart', () => {
          for (const a of sections) for (const b of sections.slice(a)) expect(distance(palette.color(`study-${a}-soft`), palette.color(`study-${b}-soft`)), `${a} and ${b}`).toBeGreaterThanOrEqual(4.4)
        })

        it('has six colours that are told apart', () => {
          for (const a of sections) for (const b of sections.slice(a)) expect(distance(palette.color(`study-${a}`), palette.color(`study-${b}`)), `${a} and ${b}`).toBeGreaterThanOrEqual(theme.startsWith('quiet') ? 23 : 18)
        })

        // Coded takes its own area hues, and its sixth is the green it also uses for success.
        it.runIf(theme !== 'coded')('is not mistaken for success or danger', () => {
          for (const n of sections) for (const other of ['ds-success', 'danger']) expect(distance(palette.color(`study-${n}`), palette.color(other)), `${n} and ${other}`).toBeGreaterThanOrEqual(15)
        })
      })
    }
  }
})
