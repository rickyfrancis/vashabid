import { describe, expect, it } from 'vitest'

import { clockOf, replayFrom } from './replay'

/** Where the video is played from for a wrong answer (#257). The moments are seconds into an invented video. */
describe('replay', () => {
  it('plays from where the question before was answered', () => {
    expect(replayFrom(3, { '2': 147, '3': 199 })).toBe(147)
  })

  it('goes back 90 seconds at most before the question was answered itself', () => {
    expect(replayFrom(3, { '2': 40, '3': 300 })).toBe(210)
  })

  it('goes back 90 seconds, but not before the start, where no question before has a moment', () => {
    expect(replayFrom(1, { '1': 130 })).toBe(40)
    expect(replayFrom(5, { '5': 30 })).toBe(0)
  })

  it('looks past a question before without a moment, and past one whose answer was changed later', () => {
    expect(replayFrom(4, { '2': 120, '4': 200 })).toBe(120)
    // Question 3 was crossed anew near the end of the video: it says nothing of where question 4 was.
    expect(replayFrom(4, { '2': 120, '3': 900, '4': 200 })).toBe(120)
  })

  it('plays an empty answer from where the question before it was answered', () => {
    expect(replayFrom(17, { '15': 700, '16': 927 })).toBe(927)
  })

  it('is offered for an empty answer only where the question directly before it has a moment', () => {
    // One left out between answered ones keeps its replay.
    expect(replayFrom(2, { '1': 7, '3': 60 })).toBe(7)
    // After the last answered one, only the next: the others would all play the same place.
    expect([replayFrom(3, { '1': 7, '2': 30 }), replayFrom(4, { '1': 7, '2': 30 }), replayFrom(5, { '1': 7, '2': 30 })]).toEqual([30, null, null])
  })

  it('is not known where neither this question nor one before it has a moment', () => {
    expect(replayFrom(2, {})).toBeNull()
    expect(replayFrom(2, { '3': 100 })).toBeNull()
  })

  it('takes no moment of Hören for a question of Lesen', () => {
    expect(replayFrom(21, { '20': 1200 })).toBeNull()
    expect(replayFrom(21, { '20': 1200, '21': 1500 })).toBe(1410)
  })

  it('writes a moment as the video does', () => {
    expect([0, 9, 147, 927, 3600, 3725].map(clockOf)).toEqual(['0:00', '0:09', '2:27', '15:27', '1:00:00', '1:02:05'])
  })
})
