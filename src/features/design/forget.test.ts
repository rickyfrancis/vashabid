import { describe, expect, it } from 'vitest'
import { forgetDesignCookies } from './forget'

describe('forgetDesignCookies', () => {
  it('removes the look of whoever just signed out, so the next person on this browser starts from the defaults', () => {
    const removed: string[] = []
    forgetDesignCookies({ delete: (name: string) => void removed.push(name) })
    expect(removed.sort()).toEqual(['vb-mode', 'vb-text', 'vb-theme'])
  })
})
