import { describe, expect, it } from 'vitest'

import { isHttpsOnly, parseHttpsOnly } from './https-only'

const over = (proto?: string) => new Headers(proto === undefined ? {} : { 'x-forwarded-proto': proto })

describe('HTTPS only', () => {
  it.each([undefined, '', 'false'])('is off when HTTPS_ONLY is %j, also for a visitor who came over HTTPS', (setting) => {
    expect(isHttpsOnly(over('https'), setting)).toBe(false)
  })

  // With more than one proxy, the first entry is the visitor's connection.
  it.each(['https', 'HTTPS', 'https, http', 'https,https'])('holds for a visitor who came over %j when it is "true"', (proto) => {
    expect(isHttpsOnly(over(proto), 'true')).toBe(true)
  })

  it.each([undefined, '', 'http', 'http, https', 'httpsx'])('does not for one who came over %j', (proto) => {
    expect(isHttpsOnly(over(proto), 'true')).toBe(false)
  })

  it.each([' ', 'TRUE', 'True', '1', 'yes', 'on', 'true ', 'false,true'])('refuses the setting %j: it must not be read as "off"', (setting) => {
    expect(() => parseHttpsOnly(setting)).toThrow(`HTTPS_ONLY is not valid: ${JSON.stringify(setting)}`)
    expect(() => isHttpsOnly(over('https'), setting)).toThrow(/^HTTPS_ONLY /)
  })
})
