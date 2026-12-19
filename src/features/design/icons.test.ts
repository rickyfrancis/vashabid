import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

const sizes: Array<[string, number]> = [
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/icon-maskable-512.png', 512],
  ['public/icons/apple-touch-icon.png', 180],
  ['public/icons/favicon-32.png', 32],
  ['public/icons/mstile-150.png', 150],
]

describe('the app icons', () => {
  for (const [file, size] of sizes) {
    it(`${file} is ${size} px square`, async () => {
      const meta = await sharp(file).metadata()
      expect([meta.width, meta.height]).toEqual([size, size])
    })
  }

  it('the favicon is an icon file and the svg is the one mark', () => {
    expect(readFileSync('app/favicon.ico').subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]))
    expect(readFileSync('public/icons/icon.svg', 'utf8')).toContain('#284A8A')
  })

  it('the iOS icon has no transparent pixel (iOS paints black behind it)', async () => {
    const { data, info } = await sharp('public/icons/apple-touch-icon.png').raw().toBuffer({ resolveWithObject: true })
    for (let i = 3; i < data.length; i += info.channels) expect(data[i]).toBe(255)
  })

  it('the maskable icon is full bleed with the mark inside the safe zone', async () => {
    const { data, info } = await sharp('public/icons/icon-maskable-512.png').raw().toBuffer({ resolveWithObject: true })
    const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)]
    // Corners are the ink blue (a mask may cut anything outside the middle 80 %).
    expect(px(0, 0)).toEqual([0x28, 0x4a, 0x8a])
    expect(px(511, 511)).toEqual([0x28, 0x4a, 0x8a])
    // No light pixel of the mark outside the central circle of 80 % diameter.
    const centre = 256
    const radius = 0.4 * 512
    for (let y = 0; y < 512; y += 2) {
      for (let x = 0; x < 512; x += 2) {
        if (Math.hypot(x - centre, y - centre) <= radius) continue
        const [r, g, b] = px(x, y)
        expect(r + g + b, `light pixel at ${x},${y}`).toBeLessThan(0x28 + 0x4a + 0x8a + 30)
      }
    }
  })
})
