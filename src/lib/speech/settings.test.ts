import { describe, expect, test } from 'vitest'

import { parseSpeechSettings } from './settings'

describe('the speech settings', () => {
  test('without SPEECH_URL there is no speech to text', () => {
    expect(parseSpeechSettings({})).toBeNull()
    expect(parseSpeechSettings({ SPEECH_URL: '  ' })).toBeNull()
  })

  test('take the address of our own service', () => {
    expect(parseSpeechSettings({ SPEECH_URL: 'http://speech:8000' })).toEqual({ kind: 'http', url: 'http://speech:8000' })
  })

  test('take the fake while developing, never in production', () => {
    expect(parseSpeechSettings({ NODE_ENV: 'development', SPEECH_URL: 'fake' })).toEqual({ kind: 'fake' })
    expect(() => parseSpeechSettings({ NODE_ENV: 'production', SPEECH_URL: 'fake' })).toThrow(/SPEECH_URL is not valid/)
  })

  test('refuse anything else, without repeating it', () => {
    for (const value of ['stt-host:9000', 'ftp://stt-host', 'http://user:secret@stt-host:9000']) {
      expect(() => parseSpeechSettings({ SPEECH_URL: value })).toThrow(/^SPEECH_URL is not valid/)
      try {
        parseSpeechSettings({ SPEECH_URL: value })
      } catch (error) {
        expect((error as Error).message).not.toContain(value)
      }
    }
  })
})
