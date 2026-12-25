import { examKeys, type ExamKey } from './registry'

/** Where an account starts (#213): the regular home, or the home of an exam. Stored: never rename `home`. */
export const startPages = ['home', ...examKeys] as const
export type StartPage = 'home' | ExamKey

export function isStartPage(value: unknown): value is StartPage {
  return typeof value === 'string' && (startPages as readonly string[]).includes(value)
}
