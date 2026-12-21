import { sha256 } from './manifest'

/**
 * The name a study letter's recording is stored under (#197): it says which text it was made from, so that a sentence
 * changed in the admin area afterwards is not read aloud with the old words.
 */
export const studyAudioName = (german: string, file: string): string => `${sha256(german).slice(0, 16)}-${file}.mp3`

export const isStudyAudioOf = (name: string, german: string): boolean => name.startsWith(`${sha256(german).slice(0, 16)}-`)
