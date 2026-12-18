import { describe, expect, test } from 'vitest'

import { FakeSpeechToText } from './fake'

describe('the fake speech service', () => {
  test('hears a German answer with the times of its words, and keeps what it was sent', async () => {
    const speech = new FakeSpeechToText()
    const result = await speech.transcribe(new Uint8Array([7]))
    expect(result.kind).toBe('heard')
    if (result.kind !== 'heard') return
    expect(result.heard.text.split(' ')).toHaveLength(result.heard.words.length)
    expect(result.heard.words.every(({ end, start }, index, words) => start < end && (index === 0 || words[index - 1].end <= start))).toBe(true)
    expect(speech.received).toEqual([new Uint8Array([7])])
  })

  test('answers what a test asks for', async () => {
    const speech = new FakeSpeechToText()
    speech.next = { kind: 'not-available' }
    expect(await speech.transcribe(new Uint8Array([1]))).toEqual({ kind: 'not-available' })
  })
})
