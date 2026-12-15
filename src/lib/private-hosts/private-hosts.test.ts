import { describe, expect, it } from 'vitest'

import { isPrivateHost, isUploadedImage, parsePrivateHosts } from './private-hosts'

const SETTING = 'admin.example.com, localhost'

function from(host: null | string, more: Record<string, string> = {}) {
  return new Headers({ ...(host === null ? {} : { host }), ...more })
}

describe('the hosts that may use the admin area and the API', () => {
  it.each([undefined, ''])('are all hosts when PRIVATE_HOSTS is %j', (setting) => {
    expect(isPrivateHost(from('www.example.com'), setting)).toBe(true)
    expect(isPrivateHost(from(null), setting)).toBe(true)
  })

  it.each(['admin.example.com', 'ADMIN.Example.com', 'admin.example.com:8443', 'localhost:3101'])(
    'include a listed host: %s',
    (host) => {
      expect(isPrivateHost(from(host), SETTING)).toBe(true)
    },
  )

  it.each([
    'www.example.com',
    'example.com',
    'x.admin.example.com',
    'admin.example.com.evil.example',
    'admin.example.com, www.example.com',
    'www.example.com:admin.example.com',
    'admin.example.com@www.example.com',
    '',
  ])('leave out every other host: %j', (host) => {
    expect(isPrivateHost(from(host), SETTING)).toBe(false)
  })

  it('leave out a request without a host', () => {
    expect(isPrivateHost(from(null), SETTING)).toBe(false)
  })

  it('are not changed by what a visitor says about forwarding', () => {
    const forwarded = {
      forwarded: 'host=admin.example.com',
      'x-forwarded-host': 'admin.example.com',
      'x-forwarded-server': 'admin.example.com',
      'x-host': 'admin.example.com',
      'x-original-host': 'admin.example.com',
    }

    expect(isPrivateHost(from('www.example.com', forwarded), SETTING)).toBe(false)
    expect(isPrivateHost(from(null, forwarded), SETTING)).toBe(false)
    expect(isPrivateHost(from('admin.example.com', { 'x-forwarded-host': 'www.example.com' }), SETTING)).toBe(true)
  })

  // Next.js passes a server action of another page on to that page itself, as a request to `localhost`.
  it('leave out a server action another page passed on', () => {
    expect(isPrivateHost(from('localhost:3000', { 'x-action-forwarded': '1' }), SETTING)).toBe(false)
    expect(isPrivateHost(from('localhost:3000', { 'x-action-forwarded': '1' }), '')).toBe(true)
  })
})

describe('a PRIVATE_HOSTS value', () => {
  it.each([
    ' ',
    ',',
    '*',
    '*.example.com',
    'https://admin.example.com',
    'admin.example.com/admin',
    'admin.example.com:port',
    'admin.example.com www.example.com',
    'admin.example.com;localhost',
    '.example.com',
    'admin..example.com',
    '::1',
  ])('that is not a list of host names is refused: %j', (setting) => {
    expect(() => parsePrivateHosts(setting)).toThrow(/^PRIVATE_HOSTS /)
    expect(() => isPrivateHost(from('www.example.com'), setting)).toThrow(/^PRIVATE_HOSTS /)
  })

  it('with one wrong host name among right ones is refused, and the message names it', () => {
    expect(() => parsePrivateHosts('admin.example.com, https://admin.example.net')).toThrow(
      '"https://admin.example.net"',
    )
  })

  it('may have ports, capitals, spaces, empty places and IP addresses', () => {
    const hosts = parsePrivateHosts(' Admin.Example.com:8443,, 10.0.0.5 , [FD00::1]:3000, ')

    expect([...(hosts ?? [])]).toEqual(['admin.example.com', '10.0.0.5', '[fd00::1]'])
  })
})

describe('an uploaded image', () => {
  it.each(['GET', 'HEAD'])('is what %s of a file of the media collection asks for', (method) => {
    expect(isUploadedImage(method, ['media', 'file', 'field.png'])).toBe(true)
  })

  it.each([
    ['POST', ['media', 'file', 'field.png']],
    ['DELETE', ['media', 'file', 'field.png']],
    ['OPTIONS', ['media', 'file', 'field.png']],
    ['GET', ['media']],
    ['GET', ['media', '1']],
    ['GET', ['media', 'file']],
    ['GET', ['media', 'file', '']],
    ['GET', ['media', 'file', '..']],
    ['GET', ['media', 'file', '../../users']],
    ['GET', ['media', 'file', '..\\..\\users']],
    ['GET', ['media', 'file', 'field.png', 'users']],
    ['GET', ['Media', 'file', 'field.png']],
    ['GET', ['users', 'file', 'field.png']],
    ['GET', ['users']],
  ])('is not what %s %j asks for', (method, path) => {
    expect(isUploadedImage(method, path)).toBe(false)
  })
})
