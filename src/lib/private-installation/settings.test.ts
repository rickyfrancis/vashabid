import { describe, expect, it } from 'vitest'

import { isMembersOnly, isSignupOpen, parseMembersOnly, parseSignupSetting } from './settings'

describe('SIGNUP', () => {
  it.each([
    [undefined, 'open'],
    ['', 'open'],
    ['open', 'open'],
    ['invitation', 'invitation'],
  ])('%j means %s', (setting, meaning) => {
    expect(parseSignupSetting(setting)).toBe(meaning)
  })

  it.each([' ', 'closed', 'Invitation', 'invitation ', 'true', 'false', 'invitations'])('refuses %j, by name', (setting) => {
    expect(() => parseSignupSetting(setting)).toThrow(/^SIGNUP is not valid: .*"invitation"/)
  })
})

describe('MEMBERS_ONLY', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['true', true],
  ])('%j means %j', (setting, meaning) => {
    expect(parseMembersOnly(setting)).toBe(meaning)
  })

  it.each([' ', 'false', 'TRUE', '1', 'yes', 'true '])('refuses %j, by name', (setting) => {
    expect(() => parseMembersOnly(setting)).toThrow(/^MEMBERS_ONLY is not valid: .*"true"/)
  })
})

describe('an installation', () => {
  it('is open to everybody without settings', () => {
    expect([isSignupOpen({}), isMembersOnly({})]).toEqual([true, false])
  })

  it('takes no sign-ups by invitation, and its pages stay open', () => {
    const env = { SIGNUP: 'invitation' }
    expect([isSignupOpen(env), isMembersOnly(env)]).toEqual([false, false])
  })

  it('for members only takes no sign-ups either: whoever signed up could read everything', () => {
    for (const SIGNUP of ['', 'open', 'invitation']) {
      const env = { MEMBERS_ONLY: 'true', SIGNUP }
      expect([isSignupOpen(env), isMembersOnly(env)]).toEqual([false, true])
    }
  })
})
