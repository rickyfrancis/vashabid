import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { mediaDirectory } from '../../../collections/media/directory'
import { VOICE_SAMPLE_FOLDER } from '../../../collections/media/voice-sample-folder'
import { audioExtensions, type AudioType } from './audio-type'

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'
const orNullIfMissing = (error: unknown) => {
  if (isMissing(error)) return null
  throw error
}

/**
 * Private files in a folder of their own in the uploads volume: the sound of the voice samples or of speaking practice, or
 * the photos of handwritten letters (#157).
 */
export class VoiceSampleFiles {
  constructor(private readonly folder = path.resolve(mediaDirectory(), VOICE_SAMPLE_FOLDER)) {}

  private at(name: string) {
    return path.join(this.folder, path.basename(name))
  }

  /** Keeps a recording, or a photo; answers the name of its file. */
  async write(bytes: Buffer, type: AudioType | 'image/jpeg'): Promise<string> {
    const name = `${randomUUID()}.${type === 'image/jpeg' ? 'jpg' : audioExtensions[type]}`
    await mkdir(this.folder, { mode: 0o700, recursive: true })
    try {
      await writeFile(this.at(name), bytes, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      // A full disk leaves part of it.
      await this.remove(name)
      throw error
    }
    return name
  }

  /** Null when there is no such file. */
  async read(name: string): Promise<Buffer | null> {
    return readFile(this.at(name)).catch(orNullIfMissing)
  }

  /** Whether the file is gone now. A failure goes to the log, with nothing about whose file it was. */
  async remove(name: string): Promise<boolean> {
    try {
      await unlink(this.at(name))
      return true
    } catch (error) {
      if (isMissing(error)) return true
      console.error('Could not remove the file of a recording; it is tried again', (error as NodeJS.ErrnoException).code)
      return false
    }
  }

  /** The names of the files last changed before this. */
  async namesBefore(time: Date): Promise<string[]> {
    const names = (await readdir(this.folder).catch(orNullIfMissing)) ?? []
    const changed = await Promise.all(names.map((name) => stat(this.at(name)).catch(orNullIfMissing)))
    return names.filter((_, index) => changed[index]?.isFile() && changed[index].mtime < time)
  }
}
