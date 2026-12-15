import { describe, expect, test } from 'vitest'

import { parseEmailSettings } from './settings'

const complete = {
  EMAIL_FROM: 'noreply@example.com',
  EMAIL_FROM_NAME: 'Vashabid',
  SITE_URL: 'https://www.example.com',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PASSWORD: 'smtp-secret',
  SMTP_PORT: '587',
  SMTP_USER: 'mailer',
}
const parse = (changes: Partial<Record<keyof typeof complete, string | undefined>> = {}) =>
  parseEmailSettings({ ...complete, ...changes })

describe('the email settings', () => {
  test('are off when none is set, or all are empty', () => {
    expect(parseEmailSettings({})).toBeNull()
    expect(parseEmailSettings({ ...Object.fromEntries(Object.keys(complete).map((name) => [name, ''])), PATH: '/bin' })).toBeNull()
  })

  test('are read when all are set', () => {
    expect(parse()).toEqual({
      from: { address: 'noreply@example.com', name: 'Vashabid' },
      siteUrl: 'https://www.example.com',
      smtp: { host: 'smtp.example.com', password: 'smtp-secret', port: 587, security: 'starttls', user: 'mailer' },
    })
  })

  test.each(Object.keys(complete) as (keyof typeof complete)[])('are refused without %s, by name', (name) => {
    expect(() => parse({ [name]: undefined })).toThrow(new RegExp(`missing: ${name}\\.`))
    expect(() => parse({ [name]: ' ' })).toThrow(new RegExp(`missing: ${name}\\.`))
  })

  test('are refused when only the site address is set', () => {
    expect(() => parseEmailSettings({ SITE_URL: 'https://www.example.com' })).toThrow(/missing: SMTP_HOST, SMTP_PORT/)
  })

  test.each([
    ['SMTP_PORT', ['0', '65536', '25.5', 'smtp', '-1', '0x19']],
    ['SMTP_HOST', ['https://smtp.example.com', 'smtp.example.com:587', 'two hosts', 'a/b']],
    ['EMAIL_FROM', ['noreply', 'noreply@', 'a@example.com, b@example.com', 'Vashabid <noreply@example.com>', 'a@example.com\r\nBcc: b@example.com']],
    ['EMAIL_FROM_NAME', ['a"b', 'a\\b', 'a\r\nBcc: b@example.com', '<a>']],
    [
      'SITE_URL',
      [
        'www.example.com',
        'http://www.example.com',
        'http://localhost.example.com',
        'ftp://www.example.com',
        'https://www.example.com/en',
        'https://www.example.com?a=b',
        'https://www.example.com/#a',
        'https://user:pass@www.example.com',
      ],
    ],
  ] as const)('refuse a %s that cannot be right', (name, values) => {
    for (const value of values) expect(() => parse({ [name]: value }), value).toThrow(new RegExp(`${name} `))
  })

  test('never repeat a password in the message', () => {
    expect(() => parse({ SMTP_HOST: undefined })).toThrow(expect.not.objectContaining({ message: expect.stringContaining('smtp-secret') }))
  })

  test.each([
    ['https://www.example.com/', 'https://www.example.com'],
    ['https://WWW.Example.com:8443', 'https://www.example.com:8443'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['http://127.0.0.1:3000', 'http://127.0.0.1:3000'],
  ])('take %s as the site address', (value, siteUrl) => {
    expect(parse({ SITE_URL: value })?.siteUrl).toBe(siteUrl)
  })

  test.each([
    ['smtp.example.com', '587', 'starttls'],
    ['smtp.example.com', '25', 'starttls'],
    ['smtp.example.com', '465', 'tls'],
    ['10.0.0.5', '1025', 'starttls'],
    ['localhost.example.com', '1025', 'starttls'],
    ['localhost', '1025', 'none'],
    ['127.0.0.1', '1025', 'none'],
    ['::1', '1025', 'none'],
    ['localhost', '465', 'tls'],
  ])('%s on port %s is reached with: %s', (host, port, security) => {
    expect(parse({ SMTP_HOST: host, SMTP_PORT: port })?.smtp.security).toBe(security)
  })
})
