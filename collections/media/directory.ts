import path from 'node:path'

/**
 * The folder the image files are kept in: `MEDIA_DIR`, an absolute path
 * outside the checkout, so a rebuild keeps the images. Without it, the
 * `media` folder of the checkout (development and CI). Payload makes the
 * folder on the first upload.
 */
export function mediaDirectory(): string {
  const directory = process.env.MEDIA_DIR?.trim()
  if (!directory) return 'media'
  if (!path.isAbsolute(directory)) throw new Error(`MEDIA_DIR must be an absolute path, not "${directory}"`)
  return directory
}
