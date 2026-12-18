import path from 'node:path'

import { mediaDirectory } from '../../../../../collections/media/directory'
import { SPEAKING_FOLDER } from '../../../../../collections/media/speaking-folder'
import { VoiceSampleFiles } from '@/features/voice-samples/files'

/** The sound of speaking practice, in a folder of its own: the voice samples' clean-up removes every file it doesn't know. */
export const speakingFiles = () => new VoiceSampleFiles(path.resolve(mediaDirectory(), SPEAKING_FOLDER))
