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

describe('the filter of Practise', () => {
  // A row that scrolls clips what sticks out of it: the focus ring needs its width and its offset (#174).
  test('leaves room for the focus ring of a chip', () => {
    expect(css).toMatch(/\.ed-filter \{[^}]*padding: 4px;/)
    expect(css).toMatch(/\.ed-filter input:focus-visible \+ \.ed-chip \{[^}]*outline: 2px[^}]*outline-offset: 2px/)
  })
})
