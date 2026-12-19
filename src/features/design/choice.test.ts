import { describe, expect, it } from 'vitest'
import { applyDesignChoice } from './choice'

const current = { theme: 'coded', mode: 'system', textSize: 'normal' } as const

describe('applyDesignChoice', () => {
  it('changes only what was asked', () => {
    expect(applyDesignChoice(current, { theme: 'native' })).toEqual({ theme: 'native', mode: 'system', textSize: 'normal' })
    expect(applyDesignChoice(current, { mode: 'dark', textSize: 'large' })).toEqual({
      theme: 'coded',
      mode: 'dark',
      textSize: 'large',
    })
  })

  it('refuses a value nobody offers', () => {
    expect(applyDesignChoice(current, { theme: 'neon', mode: 'sepia', textSize: 'huge' })).toEqual(current)
    expect(applyDesignChoice(current, { theme: 42 as never })).toEqual(current)
  })
})
