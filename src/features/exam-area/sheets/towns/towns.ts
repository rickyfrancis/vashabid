import list from './german-towns.json'
import type { Town } from './dump'

/** Farther than this from every town, none is suggested. */
const REACH_KM = 25
const EARTH_KM = 6371

const radians = (degrees: number) => (degrees * Math.PI) / 180

/** The distance over the ground (haversine). */
function km(latitude: number, longitude: number, toLatitude: number, toLongitude: number): number {
  const north = Math.sin(radians(toLatitude - latitude) / 2)
  const east = Math.sin(radians(toLongitude - longitude) / 2)
  return 2 * EARTH_KM * Math.asin(Math.sqrt(north * north + Math.cos(radians(latitude)) * Math.cos(radians(toLatitude)) * east * east))
}

const isWithin = (value: unknown, most: number): value is number => typeof value === 'number' && Math.abs(value) <= most

/**
 * The town a position is in, as nearly as a list of points says it (#257). A large city reaches far from its one point,
 * so a town's distance counts for less the more people live there: a quarter of Berlin is Berlin, and Potsdam stays
 * Potsdam. Null where no town is within 25 km, or for what is no position.
 * Known limit: some outer quarters get a neighbouring town (Bad Godesberg: Königswinter; Vegesack: Lemwerder).
 */
export function nearestTown(latitude: unknown, longitude: unknown, towns: Town[] = list.towns as Town[]): null | string {
  if (!isWithin(latitude, 90) || !isWithin(longitude, 180)) return null
  let best: null | string = null
  let least = Number.POSITIVE_INFINITY
  for (const [name, townLatitude, townLongitude, population] of towns) {
    const distance = km(latitude, longitude, townLatitude, townLongitude)
    if (distance > REACH_KM) continue
    const weighted = distance / (1 + Math.sqrt(population) / 90)
    if (weighted >= least) continue
    least = weighted
    best = name
  }
  return best
}
