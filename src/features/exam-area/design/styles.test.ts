// @vitest-environment node
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'vitest'

const css = readFileSync('src/styles/exam-design.css', 'utf8')

describe('the styles of the exam pages', () => {
  // A `font:` shorthand sets the line height too, and a class beats the 1.65 that Bangla needs (#174, G14).
  test.each([...css.matchAll(/^(\.[\w-]+)[^{\n]*\{[^}\n]*\bfont: [^;]*\/[^;]*;/gm)].map(([, selector]) => selector))('%s gives Bangla its line height back', (selector) => {
    expect(css).toMatch(new RegExp(`\\${selector}:lang\\(bn\\)[^{]*\\{[^}]*line-height: 1\\.65`))
  })
})
