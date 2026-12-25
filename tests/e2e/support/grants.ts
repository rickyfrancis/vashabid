import { isExamKey } from '../../../src/features/exams/registry'

/** What an admin switches on for a test account, from one list: exams by their keys, the rest are features. */
export const grants = (list: readonly string[]) => ({ exams: list.filter(isExamKey), features: list.filter((each) => !isExamKey(each)) })
