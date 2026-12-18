import path from 'node:path'

import { mediaDirectory } from '../../../../../collections/media/directory'
import { LETTER_PHOTO_FOLDER } from '../../../../../collections/media/letter-photo-folder'
import { VoiceSampleFiles } from '@/features/voice-samples/files'

/** The photos of handwritten letters, in a folder of their own: the voice samples' clean-up removes every file it doesn't know. */
export const letterPhotoFiles = () => new VoiceSampleFiles(path.resolve(mediaDirectory(), LETTER_PHOTO_FOLDER))
