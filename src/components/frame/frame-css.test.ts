import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** The classes a style sheet gives a look of their own: those a rule starts from, not those it only reaches inside. */
function ownClasses(path: string) {
  const selectors = readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('{')
    .flatMap((part) => part.slice(part.lastIndexOf('}') + 1).split(','))
  return new Set(selectors.map((selector) => /^\s*\.(ds-[a-z0-9-]+)/.exec(selector)?.[1]).filter(Boolean))
}

/** The sheet without its `@layer base` blocks: what is left wins over every utility of the old pages. */
function unlayered(path: string) {
  return readFileSync(path, 'utf8').replace(/@layer base \{\n[\s\S]*?\n\}\n/g, '')
}

describe('a page of today’s interface inside the frame', () => {
  it.each(['src/styles/ds-components.css', 'src/styles/frame.css'])('keeps its own spacing and text colours: the resets of %s give way to utilities', (path) => {
    expect(unlayered(path)).not.toMatch(/\.ds-(root|frame) (:where\(|\*|ul\b)/)
  })

  it('takes its dark: classes from the chosen mode inside the frame, and from the system outside it', () => {
    const variant = /@custom-variant dark \{[\s\S]*?\n\}/.exec(readFileSync('app/(frontend)/globals.css', 'utf8'))?.[0] ?? ''
    expect(variant).toContain('[data-mode="dark"] .ds-frame *')
    expect(variant).toContain('prefers-color-scheme: dark')
    expect(variant).toContain(':not(:where(.ds-frame *))')
  })

  it('gives Bangla text its font over what a component says, as before', () => {
    expect(unlayered('src/styles/ds-components.css')).toContain('.ds-root :lang(bn), .ds-root:lang(bn) {')
  })

  it.each(['success', 'warning', 'error'])('shows %s in the colour of the chosen mode, not of the system’s', (status) => {
    expect(readFileSync('src/styles/frame.css', 'utf8')).toMatch(new RegExp(`--color-${status}: var\\(--color-(ds-|danger)`))
  })
})

describe('frame.css', () => {
  it('keeps the tabs clear of a phone’s sides held sideways', () => {
    const css = readFileSync('src/styles/frame.css', 'utf8')
    const tabbar = /\n\.ds-tabbar \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(tabbar).toContain('var(--safe-left')
    expect(tabbar).toContain('env(safe-area-inset-right')
  })

  it('restyles no class of the design system’s components', () => {
    const components = ownClasses('src/styles/ds-components.css')
    expect([...ownClasses('src/styles/frame.css')].filter((name) => components.has(name))).toEqual([])
  })
})
