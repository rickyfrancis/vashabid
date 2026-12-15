import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'

async function mediaUpload() {
  vi.resetModules()
  const { Media } = await import('../../../collections/Media')
  const upload = Media.upload
  if (!upload || typeof upload !== 'object') throw new Error('Media has no upload settings')
  return upload
}

describe('image collection: where the files are kept', () => {
  afterEach(() => vi.unstubAllEnvs())

  test.each([
    ['unset', undefined],
    ['empty', ''],
  ])('MEDIA_DIR %s: the media folder of the checkout, as in development', async (_, value) => {
    vi.stubEnv('MEDIA_DIR', value)

    expect(path.resolve((await mediaUpload()).staticDir ?? '')).toBe(path.join(process.cwd(), 'media'))
  })

  test('MEDIA_DIR set: that folder', async () => {
    vi.stubEnv('MEDIA_DIR', '/srv/vashabid/media')

    expect((await mediaUpload()).staticDir).toBe('/srv/vashabid/media')
  })

  test('a relative MEDIA_DIR is refused: it would land in the checkout', async () => {
    vi.stubEnv('MEDIA_DIR', 'uploads')

    await expect(mediaUpload()).rejects.toThrow('MEDIA_DIR must be an absolute path, not "uploads"')
  })
})
