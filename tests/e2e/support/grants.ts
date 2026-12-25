import { isExamKey } from '../../../src/features/exams/registry'

/**
 * What an admin switches on for a test account, from one list: exams by their keys, the rest are features. An account
 * with the DTZ starts there, as most specs begin on its Today page; a spec about the start page says its own after this.
 */
export function grants(list: readonly string[]) {
  const exams = list.filter(isExamKey)
  return { exams, features: list.filter((each) => !isExamKey(each)), ...(exams.includes('dtz-b1') && { startPage: 'dtz-b1' as const }) }
}
