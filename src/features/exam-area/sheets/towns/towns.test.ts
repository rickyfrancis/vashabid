// @vitest-environment node
import { describe, expect, it } from 'vitest'

import list from './german-towns.json'
import { nearestTown } from './towns'

/** The town that is suggested for where a learner is (#257). Positions have two places, as the browser sends them. */
describe('the town nearest to a position', () => {
  it.each([
    // Inside a large city, in a quarter of it: the city.
    ['Berlin Mitte', 52.52, 13.4, 'Berlin'],
    ['Neukölln', 52.48, 13.44, 'Berlin'],
    ['Spandau', 52.54, 13.2, 'Berlin'],
    ['Pasing', 48.15, 11.46, 'München'],
    ['Höchst', 50.1, 8.55, 'Frankfurt am Main'],
    ['Altona', 53.55, 9.94, 'Hamburg'],
    ['Ehrenfeld', 50.95, 6.92, 'Köln'],
    ['Nürnberg', 49.45, 11.08, 'Nürnberg'],
    // A town beside a large city stays itself.
    ['Potsdam', 52.4, 13.06, 'Potsdam'],
    ['Leverkusen', 51.03, 6.98, 'Leverkusen'],
    ['Norderstedt', 53.7, 9.99, 'Norderstedt'],
    ['Offenbach', 50.1, 8.77, 'Offenbach'],
    ['Fürth', 49.48, 10.99, 'Fürth'],
    ['Neu-Ulm', 48.39, 10.01, 'Neu-Ulm'],
    ['Ulm', 48.4, 9.99, 'Ulm'],
  ])('is right in %s', (_where, latitude, longitude, town) => {
    expect(nearestTown(latitude, longitude)).toBe(town)
  })

  it.each([
    ['out at sea', 54.6, 6.2],
    ['in another country', 48.86, 2.35],
    ['on the other side of the earth', -36.85, 174.76],
  ])('is none %s, more than 25 km from every town', (_where, latitude, longitude) => {
    expect(nearestTown(latitude, longitude)).toBeNull()
  })

  it('is none for what is no position', () => {
    for (const [latitude, longitude] of [[Number.NaN, 10], [50, Number.POSITIVE_INFINITY], [91, 10], [50, 181], ['50', 10], [null, null]]) {
      expect(nearestTown(latitude, longitude)).toBeNull()
    }
  })

  it('weighs a large town against a village that is nearer, and never reaches past 25 km for it', () => {
    const towns: [string, number, number, number][] = [['Dorf', 50, 10, 200], ['Stadt', 50.04, 10, 500_000], ['Weit', 50.4, 10, 5_000_000]]
    expect(nearestTown(50.01, 10, towns)).toBe('Stadt')
    expect(nearestTown(50.001, 10, towns)).toBe('Dorf')
    expect(nearestTown(49.8, 10, towns)).toBe('Dorf')
  })

  it('comes from a list of some 11,500 places of GeoNames under their German names, small enough to keep on the server', () => {
    expect(list.source).toMatch(/GeoNames.*CC BY 4\.0/)
    expect(list.towns.length).toBeGreaterThan(11_000)
    const names = new Set(list.towns.map(([name]) => name))
    expect(names).toContain('München')
    expect(names).not.toContain('Munich')
    expect(names).not.toContain('Nuremberg')
    expect(JSON.stringify(list).length).toBeLessThan(450_000)
  })
})
