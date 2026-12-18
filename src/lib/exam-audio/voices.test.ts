import { describe, expect, it } from 'vitest'

import { assignVoices, otherVoices, voices, type SpeakingTask } from './voices'

const adult = (key: string, gender: 'female' | 'male') => ({ ageGroup: 'adult' as const, gender, key })
const task = (key: string, ...speakers: SpeakingTask['speakers']): SpeakingTask => ({ key, pool: 'form-1', speakers })
const genderOf = (id: string) => voices.find((voice) => voice.id === id)?.gender

describe('the voices of the speakers', () => {
  it('gives every speaker a voice of their gender, and two speakers of one task never the same', () => {
    const { assigned } = assignVoices([task('gespraech', adult('mira', 'female'), adult('lena', 'female'), adult('jonas', 'male'), adult('tom', 'male'))], {})

    const { gespraech } = assigned
    expect(genderOf(gespraech.mira)).toBe('female')
    expect(genderOf(gespraech.lena)).toBe('female')
    expect(genderOf(gespraech.jonas)).toBe('male')
    expect(genderOf(gespraech.tom)).toBe('male')
    expect(new Set(Object.values(gespraech)).size).toBe(4)
  })

  it('varies the voices across the tasks of one form', () => {
    const { assigned } = assignVoices([1, 2, 3].map((number) => task(`ansage-${number}`, adult('sprecherin', 'female'))), {})

    expect(new Set([1, 2, 3].map((number) => assigned[`ansage-${number}`].sprecherin)).size).toBe(3)
  })

  it('keeps the voices a task had, while they still fit', () => {
    const kept = { ansage: { sprecherin: 'kerstin-hell' }, gespraech: { jonas: 'kerstin' } }
    const { assigned } = assignVoices([task('ansage', adult('sprecherin', 'female')), task('gespraech', adult('jonas', 'male'))], kept)

    expect(assigned.ansage.sprecherin).toBe('kerstin-hell')
    expect(genderOf(assigned.gespraech.jonas)).toBe('male')
  })

  it('says which speakers have no fitting voice, and gives them none', () => {
    const { assigned, unfitting } = assignVoices([task('kita', adult('mutter', 'female'), { ageGroup: 'child', gender: 'male', key: 'kind' })], {})

    expect(unfitting).toEqual([{ ageGroup: 'child', gender: 'male', speaker: 'kind', task: 'kita' }])
    expect(assigned.kita).toBeUndefined()
  })

  it('says where an adult voice speaks for a senior or a teenager', () => {
    const { assigned, standIns } = assignVoices([task('nachbarn', { ageGroup: 'senior', gender: 'female', key: 'oma' }, { ageGroup: 'teenager', gender: 'male', key: 'enkel' })], {})

    expect(standIns).toEqual([
      { ageGroup: 'senior', speaker: 'oma', task: 'nachbarn', voice: assigned.nachbarn.oma },
      { ageGroup: 'teenager', speaker: 'enkel', task: 'nachbarn', voice: assigned.nachbarn.enkel },
    ])
    expect(genderOf(assigned.nachbarn.oma)).toBe('female')
  })

  it('names the licence of every voice, each one that allows commercial use', () => {
    for (const voice of voices) expect(['CC0-1.0']).toContain(voice.licence.name)
  })

  it('gives a task once more other voices of the same genders, still all different, or none where there is no other', () => {
    const speakers = [adult('mira', 'female'), adult('lena', 'female'), adult('jonas', 'male')]
    const before = { jonas: 'thorsten', lena: 'kerstin-hell', mira: 'kerstin' }
    const other = otherVoices(speakers, before)!

    for (const { gender, key } of speakers) {
      expect(genderOf(other[key])).toBe(gender)
      expect(other[key]).not.toBe(before[key as keyof typeof before])
    }
    expect(new Set(Object.values(other)).size).toBe(3)

    const four = [...speakers, adult('anna', 'female'), adult('eva', 'female')]
    expect(otherVoices(four, { ...before, anna: 'kerstin-tief', eva: 'kerstin' })).toBeNull()
  })

  it("a senior's other voice is again a lower one first", () => {
    expect(otherVoices([{ ageGroup: 'senior', gender: 'male', key: 'opa' }], { opa: 'thorsten-tief' })).toEqual({ opa: 'thorsten' })
  })
})
