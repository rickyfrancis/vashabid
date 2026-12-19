import type { Theme, ThemeMode } from './themes'

/** WCAG relative luminance of an sRGB colour. */
function luminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function parseColour(value: string): [number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const rgb = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(value.trim())
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  throw new Error(`Not a plain colour: ${value}`)
}

/** The WCAG contrast ratio of two colours (hex or rgb()). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(parseColour(a)), luminance(parseColour(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

type Rule = { selectors: string[]; declarations: Array<[string, string]> }

/** Top-level rules of the token file; `@media` blocks are skipped (they change size, not colour). */
function readRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules: Rule[] = []
  let depth = 0
  let start = 0
  let open = 0
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') {
      if (depth === 0) open = i
      depth += 1
    } else if (text[i] === '}') {
      depth -= 1
      if (depth === 0) {
        const prelude = text.slice(start, open).trim()
        const body = text.slice(open + 1, i)
        start = i + 1
        if (prelude.startsWith('@media')) continue
        const declarations: Array<[string, string]> = []
        for (const part of body.split(';')) {
          const colon = part.indexOf(':')
          if (colon < 0) continue
          const name = part.slice(0, colon).trim()
          if (name.startsWith('--')) declarations.push([name, part.slice(colon + 1).trim()])
        }
        rules.push({ selectors: prelude.split(',').map((s) => s.trim()), declarations })
      }
    }
  }
  return rules
}

/** The colours one theme in one mode ends up with, from the cascade of the token file. */
export function readPalette(css: string, theme: Theme, mode: ThemeMode) {
  const matches = new Set([
    '@theme static',
    ':root',
    '[data-theme]',
    `[data-theme="${theme}"]`,
    `[data-theme="${theme}"][data-mode="${mode}"]`,
  ])
  const values = new Map<string, string>()
  for (const rule of readRules(css)) {
    if (!rule.selectors.some((s) => matches.has(s))) continue
    for (const [name, value] of rule.declarations) values.set(name, value)
  }

  function resolve(value: string): string {
    const reference = /^var\((--[\w-]+)\)$/.exec(value)
    if (!reference) return value
    const next = values.get(reference[1])
    if (next === undefined) throw new Error(`Unknown token ${reference[1]}`)
    return resolve(next)
  }

  return {
    /** The raw value of any token, e.g. `raw('--flag-title-style')`. */
    raw(name: string): string {
      const value = values.get(name)
      if (value === undefined) throw new Error(`Unknown token ${name}`)
      return value
    },
    /** `color('fg')` reads `--color-fg`, as a plain colour. */
    color(name: string): string {
      const value = values.get(`--color-${name}`)
      if (value === undefined) throw new Error(`Unknown colour token --color-${name}`)
      return resolve(value)
    },
  }
}
