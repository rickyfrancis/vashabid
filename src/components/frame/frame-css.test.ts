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
