import { describe, expect, it } from 'vitest'

import { inLanguage, returnAddress } from './return-address'

describe('the address to return to after signing in', () => {
  it.each([
    '/en',
    '/bn',
    '/en/words',
    '/bn/words/der-mann?tab=forms&q=%C3%A4',
    '/en?account=deleted',
  ])('may be a page of this site: %s', (address) => {
    expect(returnAddress(address)).toBe(address)
  })

  it('loses its hash and is tidied', () => {
    expect(returnAddress('/en/a/../words#forms')).toBe('/en/words')
  })

  it.each([
    ['/en/settings/data', '/en/settings'],
    ['/bn/settings/data?x=1', '/bn/settings'],
    ['/en/settings/data/', '/en/settings'],
    ['/en/settings/./data', '/en/settings'],
    ['/en/exams/dtz-b1/voice-samples/audio/12', '/en/exams/dtz-b1/voice-samples'],
    ['/bn/exams/dtz-b1/voice-samples/audio/12/', '/bn/exams/dtz-b1/voice-samples'],
    ['/en/exams/dtz-b1/voice-samples/audio', '/en/exams/dtz-b1/voice-samples'],
  ])('is the page instead of a download there: %s', (address, page) => {
    expect(returnAddress(address)).toBe(page)
  })

  it.each([
    ['/en/words?q=/en/x', '/bn/words?q=/en/x'],
    ['/en', '/bn'],
    ['/bn/review', '/bn/review'],
    ['/en?account=deleted', '/bn?account=deleted'],
    ['/en/?x=1', '/bn/?x=1'],
  ])('can be had in the other language: %s', (address, other) => {
    expect(inLanguage(address, 'bn')).toBe(other)
  })

  it.each([
    'https://evil.example',
    'https://evil.example/en/words',
    'http:/en',
    'http:en',
    '//evil.example',
    '//evil.example/en',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '\\/evil.example',
    '/%2Fevil.example',
    '/%2f%2fevil.example',
    '/%5Cevil.example',
    '%2F%2Fevil.example',
    'https%3A%2F%2Fevil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/./\\evil.example',
    '/.//evil.example',
    '/en/..//evil.example',
    '/en/../..//evil.example',
    '/en/%2e%2e//evil.example',
    '/en\\..\\..\\\\evil.example',
    '/en@evil.example',
    '/en.evil.example',
    '/english',
    '/EN/words',
    '//en/words',
    'en/words',
    '@evil.example',
    '.evil.example',
    'javascript:alert(1)',
    'data:text/html,x',
    ' /en',
    '/',
    '/admin',
    '/api/users',
    '',
    '/en/' + 'a'.repeat(3000),
  ])('may be nothing else: %j', (address) => {
    expect(returnAddress(address)).toBeNull()
  })

  it.each([undefined, null, 1, ['/en', '/bn'], {}])('may be no other kind of value: %j', (address) => {
    expect(returnAddress(address)).toBeNull()
  })
})
