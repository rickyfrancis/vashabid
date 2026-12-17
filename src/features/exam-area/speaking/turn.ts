import { dayNumber, type Day } from '../days'
import { speakingParts, type SpeakingPart } from './run'

/** The speaking task for a day: the parts take turns, and of the part it is the first task in the order they are offered. */
export function taskOfTheDay<Task extends { part: SpeakingPart }>(tasks: readonly Task[], day: Day): null | Task {
  const turn = dayNumber(day) % speakingParts.length
  for (const part of [...speakingParts.slice(turn), ...speakingParts.slice(0, turn)]) {
    const task = tasks.find((each) => each.part === part)
    if (task) return task
  }
  return null
}
