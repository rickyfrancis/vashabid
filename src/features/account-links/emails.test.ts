import { describe, expect, test } from 'vitest'

import { locales } from '@/features/i18n/types'
import { accountEmail, type AccountEmailKind } from './emails'

const url = 'https://www.example.com/en/reset-password?token=abc_DEF-123'
const kinds: AccountEmailKind[] = ['reset-password', 'confirm-address', 'password-changed', 'invitation']

describe.each(locales)('the emails in %s', (locale) => {
  test.each(kinds)('%s: has the link in text and HTML, and no other address', (kind) => {
    const { html, text } = accountEmail(kind, locale, url)

    expect(text.match(/https?:\S+/g)).toEqual([url])
    expect([...html.matchAll(/(?:href|src)="([^"]*)"/g)].map(([, address]) => address)).toEqual([url])
    expect(html).toContain(`>${url}<`)
  })

  test.each(kinds)('%s: loads nothing and names its language', (kind) => {
    const { html } = accountEmail(kind, locale, url)

    expect(html).toContain(`<html lang="${locale}">`)
    expect(html).not.toMatch(/<(?:img|link|script|iframe)|url\(/)
  })

  test.each(kinds)('%s: says the same in text as in HTML', (kind) => {
    const { html, text } = accountEmail(kind, locale, url)
    const said = new DOMParser().parseFromString(html, 'text/html').body.textContent?.replace(/\s+/g, ' ') ?? ''

    for (const line of text.split('\n').filter(Boolean)) expect(said).toContain(line)
  })
})

test('each email has its own subject, in the language of the account', () => {
  const subjects = locales.flatMap((locale) => kinds.map((kind) => accountEmail(kind, locale, url).subject))

  expect(new Set(subjects).size).toBe(subjects.length)
  expect(accountEmail('reset-password', 'en', url).subject).toBe('Set a new password for Vashabid')
  expect(accountEmail('reset-password', 'bn', url).subject).toBe('ভাষাবিদের জন্য নতুন পাসওয়ার্ড দিন')
})

test('an address in the HTML cannot break out of its attribute', () => {
  expect(accountEmail('reset-password', 'en', 'https://www.example.com/?a=1&b="><script>').html).not.toContain('"><script>')
})
