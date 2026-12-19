import { describe, expect, it } from 'vitest'
import { designAreas, isNewDesign, type DesignSwitches } from './rollout'

const allOff: DesignSwitches = { frame: false, exam: false, players: false }
const learner = { role: 'learner' } as const
const admin = { role: 'admin' } as const

describe('who sees the new design', () => {
  it('shows nothing new to a signed-out visitor while an area is off', () => {
    for (const area of designAreas) expect(isNewDesign(area, null, allOff)).toBe(false)
  })

  it('shows nothing new to a learner while an area is off', () => {
    for (const area of designAreas) expect(isNewDesign(area, learner, allOff)).toBe(false)
  })

  it('shows an admin the new design everywhere, whatever is switched on', () => {
    for (const area of designAreas) expect(isNewDesign(area, admin, allOff)).toBe(true)
  })

  it('switches one area on for visitors and learners and leaves the others', () => {
    const examOn = { ...allOff, exam: true }
    expect(isNewDesign('exam', learner, examOn)).toBe(true)
    expect(isNewDesign('exam', null, examOn)).toBe(true)
    expect(isNewDesign('frame', learner, examOn)).toBe(false)
    expect(isNewDesign('players', null, examOn)).toBe(false)
  })

  it('lets an admin look at the old interface', () => {
    expect(isNewDesign('frame', admin, allOff, { adminViewsOld: true })).toBe(false)
    expect(isNewDesign('frame', admin, { ...allOff, frame: true }, { adminViewsOld: true })).toBe(false)
  })

  it('does not let a learner choose', () => {
    expect(isNewDesign('frame', learner, allOff, { adminViewsOld: true })).toBe(false)
    expect(isNewDesign('frame', learner, { ...allOff, frame: true }, { adminViewsOld: true })).toBe(true)
  })
})
