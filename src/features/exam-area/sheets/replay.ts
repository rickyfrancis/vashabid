import { questionOf } from './table'

/** How long before its own answer a replay starts at most, in seconds. */
export const REPLAY_SECONDS = 90

/**
 * Where the video is played from to hear a question again (#257), pure. `moments`: the seconds into the video at which
 * each number was answered. The questions of a recording come in their order, so a question begins after the one before
 * it was answered: the nearest lower number of the same area that has a moment, and one not later than this answer's
 * own, which would be of a mark changed afterwards. Never more than 90 seconds before the own answer.
 *
 * Without a moment of its own, only the question directly before says where this one was: further on, every empty answer
 * would play the same place. Null, and no replay, where nothing says where the question was.
 */
export function replayFrom(number: number, moments: Readonly<Record<string, number>>): null | number {
  const area = questionOf(number)?.area
  const own = moments[number]
  if (own === undefined) return questionOf(number - 1)?.area === area ? (moments[number - 1] ?? null) : null
  let before: null | number = null
  for (let each = number - 1; before === null && questionOf(each)?.area === area; each--) {
    const moment = moments[each]
    if (moment !== undefined && moment <= own) before = moment
  }
  return Math.max(before ?? 0, own - REPLAY_SECONDS, 0)
}

/** A moment as a player writes it: 2:27, 1:02:05. */
export function clockOf(seconds: number): string {
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  const two = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`
}
