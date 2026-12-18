import path from 'node:path'

import { mediaDirectory } from '../../../collections/media/directory'

/** The folder in `MEDIA_DIR` that holds the pictures of catalogue questions (#152). The route for images does not reach into folders. */
export const LID_PICTURES_FOLDER = 'lid-pictures'

export const lidPicturesFolder = (): string => path.resolve(mediaDirectory(), LID_PICTURES_FOLDER)

/** A stored picture's file name: a SHA-256 hash and the extension of its type, nothing that could leave the folder. */
export const isPictureFileName = (name: string): boolean => /^[0-9a-f]{64}\.(avif|jpg|png|webp)$/.test(name)
