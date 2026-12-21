import { createHash } from 'node:crypto'

/**
 * The voices the listening tasks are spoken with (#146, ADR 0010): two adult voices of Piper, each as it is and a little
 * lower and higher, so that the speakers of one task sound different. Their licences allow commercial use; the voices
 * of Piper whose licence does not, or can't be found, are not here.
 */

export type Gender = 'female' | 'male'

export interface Voice {
  gender: Gender
  /** Stable: the manifest of an exam bundle names voices by it. */
  id: string
  licence: { name: string; source: string; url: string }
  /** The Piper voice, as its files are named. */
  model: string
  /** Higher or lower than the voice itself, in semitones. */
  semitones: number
  /** Faster or slower: 1 is as the voice speaks. */
  tempo: number
}

const thorsten = {
  gender: 'male',
  licence: { name: 'CC0-1.0', source: 'Thorsten-Voice dataset (Thorsten Müller)', url: 'https://huggingface.co/rhasspy/piper-voices/blob/main/de/de_DE/thorsten/high/MODEL_CARD' },
  model: 'de_DE-thorsten-high',
} as const
const kerstin = {
  gender: 'female',
  licence: { name: 'CC0-1.0', source: 'Kerstin voice dataset (OHF-Voice)', url: 'https://huggingface.co/rhasspy/piper-voices/blob/main/de/de_DE/kerstin/medium/MODEL_CARD' },
  model: 'de_DE-kerstin-medium',
} as const

/** In the order a voice is chosen for an adult; a senior gets the lower ones first, a teenager the higher ones. */
export const voices: readonly Voice[] = [
  { ...thorsten, id: 'thorsten', semitones: 0, tempo: 1 },
  { ...thorsten, id: 'thorsten-tief', semitones: -2.5, tempo: 0.95 },
  { ...thorsten, id: 'thorsten-hell', semitones: 2, tempo: 1.04 },
  { ...kerstin, id: 'kerstin', semitones: 0, tempo: 1 },
  { ...kerstin, id: 'kerstin-tief', semitones: -2.5, tempo: 0.95 },
  { ...kerstin, id: 'kerstin-hell', semitones: 2, tempo: 1.04 },
]

export const voiceById = (id: string): undefined | Voice => voices.find((voice) => voice.id === id)

/**
 * The one voice a study letter is read in (#197): one of the two installed voices as they are, the same for a letter
 * every time, so that both are heard across the letters.
 */
export const studyVoiceOf = (key: string): Voice => {
  const plain = voices.filter(({ semitones, tempo }) => semitones === 0 && tempo === 1)
  return plain[createHash('sha256').update(key).digest()[0] % plain.length]
}

/** A task with what its speakers are: its pool, so that the tasks of one form sound different. */
export interface SpeakingTask {
  key: string
  pool: string
  speakers: { ageGroup: string; gender: string; key: string }[]
}

/** Voices by speaker, by task. */
export type VoiceChoice = Record<string, Record<string, string>>

export interface VoiceAssignment {
  /** Only tasks whose speakers all have a voice. */
  assigned: VoiceChoice
  /** Speakers who are not adults and speak with an adult voice, as the maintainer decided. */
  standIns: { ageGroup: string; speaker: string; task: string; voice: string }[]
  /** Speakers no voice fits: their task gets no audio. */
  unfitting: { ageGroup: string; gender: string; speaker: string; task: string }[]
}

const speaksFor = ['adult', 'senior', 'teenager']

/** The voices of a gender, in the order this age group prefers them. */
function candidates(gender: string, ageGroup: string): Voice[] {
  const ofGender = voices.filter((voice) => voice.gender === gender)
  const preferred = ageGroup === 'senior' ? 'tief' : ageGroup === 'teenager' ? 'hell' : null
  return preferred ? [...ofGender.filter(({ id }) => id.endsWith(preferred)), ...ofGender.filter(({ id }) => !id.endsWith(preferred))] : ofGender
}

/**
 * A voice for every speaker, in the order of the tasks. A task keeps the voices it had while they still fit. Otherwise
 * each speaker gets a voice of their gender that no other speaker of the task has, the one used longest ago in the pool.
 */
export function assignVoices(tasks: readonly SpeakingTask[], kept: VoiceChoice): VoiceAssignment {
  const result: VoiceAssignment = { assigned: {}, standIns: [], unfitting: [] }
  /** When each voice was last used in each pool, by the place of the task. */
  const lastUsed = new Map<string, Map<string, number>>()

  tasks.forEach(({ key, pool, speakers }, place) => {
    const unfit = speakers.filter(({ ageGroup, gender }) => !speaksFor.includes(ageGroup) || candidates(gender, ageGroup).length === 0)
    if (unfit.length > 0) {
      result.unfitting.push(...unfit.map(({ ageGroup, gender, key: speaker }) => ({ ageGroup, gender, speaker, task: key })))
      return
    }
    const used = lastUsed.get(pool) ?? new Map<string, number>()
    lastUsed.set(pool, used)
    const before = kept[key] ?? {}
    const fits = speakers.every(({ ageGroup, gender, key: speaker }) => candidates(gender, ageGroup).some(({ id }) => id === before[speaker]))
    const keepsAll = fits && new Set(speakers.map(({ key: speaker }) => before[speaker])).size === speakers.length
    const chosen: Record<string, string> = {}
    const standIns: VoiceAssignment['standIns'] = []
    for (const { ageGroup, gender, key: speaker } of speakers) {
      if (keepsAll) {
        chosen[speaker] = before[speaker]
      } else {
        const free = candidates(gender, ageGroup).filter(({ id }) => !Object.values(chosen).includes(id))
        // Never used first, then the one used longest ago; among equals the preferred one.
        const [voice] = free.toSorted((a, b) => (used.get(a.id) ?? -1) - (used.get(b.id) ?? -1))
        if (!voice) {
          result.unfitting.push({ ageGroup, gender, speaker, task: key })
          return
        }
        chosen[speaker] = voice.id
      }
      if (ageGroup !== 'adult') standIns.push({ ageGroup, speaker, task: key, voice: chosen[speaker] })
    }
    for (const id of Object.values(chosen)) used.set(id, place)
    result.assigned[key] = chosen
    result.standIns.push(...standIns)
  })
  return result
}

/**
 * Other voices for a task whose recording failed its check, to make it once more: each speaker one of their gender that
 * is not the one they had, preferred as for their age group, no two the same. None when there is no such choice.
 */
export function otherVoices(speakers: SpeakingTask['speakers'], before: Readonly<Record<string, string>>): null | Record<string, string> {
  function choose(index: number, chosen: Record<string, string>): null | Record<string, string> {
    if (index === speakers.length) return chosen
    const { ageGroup, gender, key } = speakers[index]
    for (const { id } of candidates(gender, ageGroup)) {
      if (id === before[key] || Object.values(chosen).includes(id)) continue
      const found = choose(index + 1, { ...chosen, [key]: id })
      if (found) return found
    }
    return null
  }
  return choose(0, {})
}
