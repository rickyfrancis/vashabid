// @vitest-environment node
import sharp from 'sharp'
import { describe, expect, test } from 'vitest'

import { audioTypeOf } from './audio-type'
import { tone } from './test-support/tones'

describe('the type of a recording', () => {
  test.each([
    ['webm', 'audio/webm'],
    ['ogg', 'audio/ogg'],
    ['mp4', 'audio/mp4'],
  ] as const)('is what its first bytes say: %s', (extension, type) => {
    expect(audioTypeOf(tone(extension))).toBe(type)
  })

  test('is none for anything else, also an image in the container that MP4 uses', async () => {
    const picture = sharp({ create: { background: '#c33', channels: 3, height: 4, width: 6 } })
    for (const bytes of [
      Buffer.from(''),
      Buffer.from('<!doctype html><script>alert(1)</script>'),
      Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1'),
      await picture.clone().png().toBuffer(),
      await picture.clone().avif().toBuffer(),
    ]) {
      expect(audioTypeOf(bytes)).toBeNull()
    }
  })
})
